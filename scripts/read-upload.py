"""Bounded, offline parser for Spark uploads. Input is an untrusted byte stream."""
import base64
import csv
import datetime
import io
import json
import re
import resource
import subprocess
import sys
import zipfile
from pathlib import PurePosixPath
from xml.etree import ElementTree as ET

resource.setrlimit(resource.RLIMIT_CPU, (8, 8))
if sys.platform == "linux":
    resource.setrlimit(resource.RLIMIT_AS, (384 * 1024**2,) * 2)

MAX_ROWS = 10000
MAX_TEXT = 2 * 1024**2


def xml(archive, name):
    item = archive.getinfo(name)
    if item.file_size > 8 * 1024**2:
        raise ValueError("XML exceeds limit")
    data = archive.read(item)
    if b"\0" in data or b"<!DOCTYPE" in data.upper() or b"<!ENTITY" in data.upper():
        raise ValueError("Unsupported XML")
    return ET.fromstring(data)


def office(data, kind):
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        items = archive.infolist()
        if len(items) > 3000 or sum(item.file_size for item in items) > 64 * 1024**2:
            raise ValueError("Archive exceeds limit")
        if kind == "docx":
            word = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
            root = xml(archive, "word/document.xml")
            body = root.find(word + "body")
            yield "Body", [["".join(t.text or "" for t in p.iter(word + "t"))]
                           for p in body.iter(word + "p")]
            for number, table in enumerate(body.iter(word + "tbl"), 1):
                yield f"Table {number}", [[" ".join(t.text or "" for t in cell.iter(word + "t"))
                                          for cell in row.findall(word + "tc")]
                                         for row in table.findall(word + "tr")]
        else:
            rel = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}"
            pres = "{http://schemas.openxmlformats.org/presentationml/2006/main}"
            art = "{http://schemas.openxmlformats.org/drawingml/2006/main}"
            targets = {item.attrib["Id"]: item.attrib["Target"]
                       for item in xml(archive, "ppt/_rels/presentation.xml.rels")
                       if item.attrib["Type"].endswith("/slide") and item.get("TargetMode") != "External"}
            ids = xml(archive, "ppt/presentation.xml").find(pres + "sldIdLst")
            for number, slide in enumerate(ids, 1):
                target = targets[slide.attrib[rel + "id"]]
                path = str(PurePosixPath("ppt", target)) if not target.startswith("/") else target[1:]
                root = xml(archive, path)
                yield f"Slide {number}", [["".join(t.text or "" for t in p.iter(art + "t"))]
                                          for p in root.iter(art + "p")]
                for index, table in enumerate(root.iter(art + "tbl"), 1):
                    yield f"Slide {number}, table {index}", [[" ".join(t.text or "" for t in cell.iter(art + "t"))
                                                             for cell in row.findall(art + "tc")]
                                                            for row in table.findall(art + "tr")]


def extract(data, kind):
    if kind == "csv":
        yield "CSV", csv.reader(io.StringIO(data.decode("utf-8-sig"), newline=""), strict=True)
    elif kind == "md":
        yield "Markdown", ([line] for line in data.decode("utf-8-sig").splitlines())
    elif kind == "pdf":
        if not data.startswith(b"%PDF-"):
            raise ValueError("Expected PDF")
        result = subprocess.run(["pdftotext", "-enc", "UTF-8", "-layout", "-", "-"],
                                input=data, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                                timeout=7, check=True)
        for number, page in enumerate(result.stdout.decode().split("\f"), 1):
            if page.strip():
                yield f"Page {number}", ([line] for line in page.splitlines())
    elif kind == "xls":
        import xlrd

        book = xlrd.open_workbook(file_contents=data, on_demand=True)
        for sheet in book.sheets():
            def grid():
                for index in range(sheet.nrows):
                    row = []
                    for cell in sheet.row(index):
                        value = cell.value
                        if cell.ctype == xlrd.XL_CELL_DATE:
                            value = xlrd.xldate_as_datetime(value, book.datemode).isoformat()
                        elif cell.ctype == xlrd.XL_CELL_BOOLEAN:
                            value = bool(value)
                        elif cell.ctype == xlrd.XL_CELL_ERROR:
                            value = xlrd.error_text_from_code.get(value, "#ERROR!")
                        row.append(value)
                    yield row
            yield sheet.name, grid()
    elif kind == "xlsx":
        import openpyxl

        with zipfile.ZipFile(io.BytesIO(data)) as archive:
            items = archive.infolist()
            if len(items) > 3000 or sum(item.file_size for item in items) > 64 * 1024**2:
                raise ValueError("Archive exceeds limit")
        book = openpyxl.load_workbook(io.BytesIO(data), read_only=True, data_only=True, keep_links=False)
        try:
            for sheet in book.worksheets:
                if sheet.max_column and sheet.max_column > 256:
                    raise ValueError("Sheet exceeds column limit")
                yield sheet.title, ([value.isoformat() if isinstance(value, (datetime.date, datetime.time))
                                    else value for value in row] for row in sheet.values)
        finally:
            book.close()
    elif kind in {"docx", "pptx"}:
        yield from office(data, kind)
    else:
        raise ValueError("Unsupported format")


if sys.argv[1] == "pdf-layout":
    page = int(sys.argv[2])
    if not 1 <= page <= 500:
        raise ValueError("Invalid PDF page")
    original = sys.stdin.buffer.read(16 * 1024**2 + 1)
    args = ["pdftotext", "-enc", "UTF-8", "-f", str(page), "-l", str(page)]

    def read_page(mode):
        return subprocess.run(args + [mode, "-", "-"], input=original, stdout=subprocess.PIPE,
                              stderr=subprocess.DEVNULL, check=True, timeout=5).stdout

    physical = read_page("-layout").decode().split("\f")[0].splitlines()
    words = []
    for word in ET.fromstring(read_page("-bbox-layout")).findall(".//{*}word"):
        bounds = [float(word.get(key)) for key in ("xMin", "yMin", "xMax", "yMax")]
        if word.text:
            words.append((word.text, bounds))
    if len(words) > 4000:
        raise ValueError("PDF page has too many text fragments")
    bands = []
    for token, bounds in sorted(words, key=lambda item: item[1][3]):
        if not bands or bounds[3] - bands[-1][0] > 3.5:
            bands.append((bounds[3], []))
        bands[-1][1].append((token, bounds))
    prepared = [sorted(words, key=lambda item: item[1][0]) for _, words in bands]

    def match_cells(cells, band):
        tokens = [token for token, _ in band]
        cursor = 0
        hits = []
        for column, cell in enumerate(cells):
            targets = [cell.split()]
            if column == 0 or (column == 1 and cells[0] == "l"):
                label = re.sub(r"\([a-z]\)$", "", re.sub(r"^l\s+", "", cell)).strip()
                if label and label.split() != targets[0]:
                    targets.append(label.split())
            for index in range(cursor, len(tokens)):
                target = next((part for part in targets if tokens[index:index + len(part)] == part), None)
                if target is None:
                    continue
                matched = band[index:index + len(target)]
                if column == 0 and len(matched) > 1 and matched[0][0] == "l":
                    matched = matched[1:]
                boxes = [box for _, box in matched]
                left = min(box[0] for box in boxes)
                top = min(box[1] for box in boxes)
                right = max(box[2] for box in boxes)
                bottom = max(box[3] for box in boxes)
                hits.append({"column": column, "text": cell,
                             "box": [round(v * 100 / 72, 2) for v in (left, top, right-left, bottom-top)]})
                cursor = index + len(target)
                break
        return hits

    layout = []
    ambiguous = []
    for row, value in enumerate(physical, 1):
        cells = re.split(r"\s{2,}", value.strip())
        if not value.strip() or len(cells) > 50:
            continue
        matches = sorted((match_cells(cells, band) for band in prepared), key=len, reverse=True)
        if not matches or len(matches[0]) < max(1 if len(cells) == 1 else 2, len(cells)-1):
            continue
        best = [match for match in matches if len(match) == len(matches[0])]
        if len(best) == 1:
            layout.append({"row": row, "text": value.strip(), "cells": best[0]})
        else:
            ambiguous.append((row, value.strip(), best))
    confirmed = layout[:]
    for row, value, candidates in ambiguous:
        previous = next((item for item in reversed(confirmed) if item["row"] < row), None)
        following = next((item for item in confirmed if item["row"] > row), None)
        if not previous or not following:
            continue
        low, high = previous["cells"][0]["box"][1], following["cells"][0]["box"][1]
        between = [match for match in candidates if low - 2 <= match[0]["box"][1] <= high + 2]
        if len(between) == 1:
            layout.append({"row": row, "text": value, "cells": between[0]})
    layout.sort(key=lambda item: item["row"])
    json.dump({"rows": layout}, sys.stdout, ensure_ascii=False)
    sys.exit()

if sys.argv[1] == "pdf-text-region":
    page, x, y, width, height = map(int, sys.argv[2:])
    if not 1 <= page <= 500 or not (0 <= x < 1600 and 0 <= y < 1600 and
                                    8 <= width <= 1600-x and 8 <= height <= 1600-y):
        raise ValueError("Invalid PDF text region")
    args = ["pdftotext", "-enc", "UTF-8", "-layout", "-r", "100", "-f", str(page),
            "-l", str(page), "-x", str(x), "-y", str(y), "-W", str(width), "-H", str(height), "-", "-"]
    result = subprocess.run(args, input=sys.stdin.buffer.read(16 * 1024**2 + 1),
                            stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, check=True, timeout=7)
    lines = [line.strip() for line in result.stdout.decode().splitlines() if line.strip()]
    if len(lines) > 120 or sum(len(line) for line in lines) > 60000:
        raise ValueError("Select a smaller text region")
    json.dump({"lines": lines}, sys.stdout, ensure_ascii=False)
    sys.exit()

if sys.argv[1] == "pdf-image":
    page, *region = map(int, sys.argv[2:])
    if not 1 <= page <= 500 or len(region) not in (0, 4):
        raise ValueError("Invalid PDF image request")
    args = ["pdftocairo", "-png", "-singlefile", "-r", "100", "-f", str(page), "-l", str(page)]
    if region:
        x, y, width, height = region
        if not (0 <= x < 1600 and 0 <= y < 1600 and 8 <= width <= 1600-x and 8 <= height <= 1600-y):
            raise ValueError("Invalid crop")
        args += ["-x", str(x), "-y", str(y), "-W", str(width), "-H", str(height)]
    else:
        args += ["-x", "0", "-y", "0", "-W", "1600", "-H", "1600"]
    original = sys.stdin.buffer.read(16 * 1024**2 + 1)
    image = subprocess.run(args + ["-", "-"], input=original, stdout=subprocess.PIPE,
                           stderr=subprocess.DEVNULL, check=True, timeout=8).stdout
    if not image.startswith(b"\x89PNG") or len(image) > 2 * 1024**2:
        raise ValueError("PDF image exceeds limit")
    json.dump({"png": base64.b64encode(image).decode()}, sys.stdout)
    sys.exit()

sections = []
count = size = 0
for label, grid in extract(sys.stdin.buffer.read(16 * 1024**2 + 1), sys.argv[1]):
    rows = []
    for row in grid:
        count += 1
        size += len(json.dumps(row, ensure_ascii=False).encode())
        if count > MAX_ROWS or size > MAX_TEXT or len(row) > 256:
            raise ValueError("Extracted text or grid exceeds limit")
        rows.append(row)
    if len(sections) >= 500:
        raise ValueError("Too many sections")
    sections.append({"label": label, "rows": rows})
json.dump(sections, sys.stdout, ensure_ascii=False, allow_nan=False)
