"""Bounded, offline parser for Spark uploads. Input is an untrusted byte stream."""
import base64
import csv
import datetime
from html import unescape, escape
from html.parser import HTMLParser
from itertools import chain
from functools import lru_cache
import io
import heapq
import hashlib
import zlib
import json
import re
import resource
import subprocess
import sys
import tempfile
import zipfile
from pathlib import PurePosixPath
from xml.etree import ElementTree as ET

resource.setrlimit(resource.RLIMIT_CPU, (8, 8))
if sys.platform == "linux":
    resource.setrlimit(resource.RLIMIT_AS, (384 * 1024**2,) * 2)

def read_original():
    limit = 32 * 1024**2
    data = sys.stdin.buffer.read(limit + 1)
    if len(data) > limit:
        raise ValueError("File exceeds limit")
    return data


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


class HtmlGrid:
    """Keep cell positions, including space occupied by merged cells."""
    def __init__(self):
        self.grid = []
        self.headers = 0
        self.caption = []
        self.in_caption = False
        self.row = None
        self.cell = None
        self.pending = {}
        self.used = 0
        self.invalid = False

    def start(self, tag, attrs):
        if self.invalid:
            return
        if tag == "tr":
            self.end("tr")
            self.row = {}
            self.header_only = True
            for col, (remaining, value) in list(self.pending.items()):
                self.row[col] = value
                if remaining == 1:
                    del self.pending[col]
                else:
                    self.pending[col] = (remaining - 1, value)
            self.column = 0
        elif tag in {"th", "td"} and self.row is not None:
            self.end("td")
            attrs = dict(attrs)
            if tag == "td" or attrs.get("scope") in {"row", "rowgroup"}:
                self.header_only = False
            def span(key):
                value = attrs.get(key) or "1"
                return int(value) if re.fullmatch(r"[0-9]{1,3}", value) else 1
            self.width, self.height = max(1, span("colspan")), max(1, span("rowspan"))
            self.cell = []
        elif tag == "caption":
            self.in_caption = True
        elif tag in {"p", "div", "br"} and self.cell is not None:
            self.cell.append(" ")

    def data(self, value):
        if self.in_caption:
            self.caption.append(value)
        elif self.cell is not None:
            self.cell.append(value)

    def end(self, tag):
        if self.invalid:
            return
        if tag == "caption":
            self.in_caption = False
        if tag in {"td", "th", "tr"} and self.cell is not None:
            while self.column in self.row:
                self.column += 1
            value = " ".join("".join(self.cell).split())
            self.cell = None
            if (self.column + self.width > 256 or self.height > 256
                    or len(value.encode()) * self.width > MAX_TEXT):
                self.invalid = True
                return
            for col in range(self.column, self.column + self.width):
                self.row[col] = value
                if self.height > 1:
                    self.pending[col] = (self.height - 1, value)
            self.column += self.width
        if tag == "tr" and self.row is not None:
            if self.row:
                if sum(len(value) for value in self.row.values()) > MAX_TEXT:
                    self.invalid = True
                    return
                row = [self.row.get(i, "") for i in range(max(self.row) + 1)]
                self.used += len(json.dumps(row, ensure_ascii=False).encode())
                if self.used > MAX_TEXT or len(self.grid) >= MAX_ROWS:
                    self.invalid = True
                    return
                if self.header_only and self.headers == len(self.grid):
                    self.headers += 1
                self.grid.append(row)
            self.row = None


def observations(table):
    """Numeric cells under explicit column headers, with the nearest row label."""
    if not table.headers:
        return
    yield ["Metric", "Column heading", "Reported", "Value", "Unit", "Scale", "Table row", "Table column"]
    number = re.compile(r"([$€£¥]?)([(]?)([+-]?(?:[0-9]{1,3}(?:,[0-9]{3})+|[0-9]+)(?:[.][0-9]+)?)([)]?)(%|bps|[kKmMbB]|c)?")
    for index, row in enumerate(table.grid[table.headers:], table.headers + 1):
        label = ""
        for col, cell in enumerate(row):
            if not cell:
                continue
            heading = " / ".join(dict.fromkeys(r[col] for r in table.grid[:table.headers] if col < len(r) and r[col]))
            if not heading:
                label = cell
                continue
            # Keep the exact reading, including any trailing reference marker.
            match = number.fullmatch(re.sub(r"(?<=[%a-zA-Z0-9])[（(][0-9]{1,2}[）)]$", "", cell))
            if not match or not label:
                continue
            currency, opening, digits, closing, suffix = match.groups()
            if bool(opening) != bool(closing):
                continue
            value = float(digits.replace(",", "")) * (-1 if opening else 1)
            if not (-float("inf") < value < float("inf")):
                continue
            scale = currency and {"k":"thousands","m":"millions","b":"billions"}.get((suffix or "").lower())
            yield [label, heading, cell, value, currency or ("" if scale else suffix or ""),
                   scale or "ones", index, col + 1]


class FilingText(HTMLParser):
    """Read text only. Never load resources, interpret styles or render markup."""
    boundaries = {"p", "div", "br", "tr", "li", "h1", "h2", "h3", "h4", "section"}
    ignored = {"head", "script", "style", "template", "noscript", "ix:hidden", "ix:header"}

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.lines = []
        self.parts = []
        self.suppressed = []
        self.total = 0
        self.tables = []
        self.table_stack = []
        self.table_count = 0
        self.table_bytes = 0

    def flush(self):
        line = " ".join("".join(self.parts).split())
        self.parts.clear()
        if line:
            self.total += len(line)
            if self.total > MAX_TEXT:
                raise ValueError("Extracted text exceeds limit")
            self.lines.append(line)

    def handle_starttag(self, tag, attrs):
        if tag in self.ignored:
            self.suppressed.append(tag)
        if not self.suppressed:
            if tag == "table":
                self.table_count += 1
                table = HtmlGrid() if len(self.table_stack) < 16 else None
                if table:
                    table.ordinal = self.table_count
                self.table_stack.append(table)
            elif self.table_stack and self.table_stack[-1]:
                self.table_stack[-1].start(tag, attrs)
            if tag in self.boundaries:
                self.flush()
            elif tag in {"td", "th"}:
                self.parts.append(" ")

    def handle_endtag(self, tag):
        if self.suppressed:
            if tag == self.suppressed[-1]:
                self.suppressed.pop()
        else:
            if self.table_stack:
                table = self.table_stack[-1]
                if tag == "table":
                    self.table_stack.pop()
                    if table:
                        table.end("tr")
                        if not table.invalid and any(len(row) > 1 for row in table.grid):
                            self.table_bytes += table.used
                            # Under the section/byte caps, prefer repeated records over layout tables.
                            populated = sum(len({cell for cell in row if cell}) >= 2 for row in table.grid)
                            priority = (populated >= 3, min(populated, 100), bool(table.caption), -table.ordinal)
                            heapq.heappush(self.tables, (priority, table))
                            while len(self.tables) > 499 or self.table_bytes > MAX_TEXT:
                                _, evicted = heapq.heappop(self.tables)
                                self.table_bytes -= evicted.used
                elif table:
                    table.end(tag)
            if tag in self.boundaries:
                self.flush()

    def handle_data(self, data):
        if not self.suppressed:
            self.parts.append(data)
            if self.table_stack and self.table_stack[-1]:
                self.table_stack[-1].data(data)


def json_tables(data):
    value = json.loads(data)
    if isinstance(value, dict) and isinstance(value.get("facts"), dict) and "cik" in value:
        def facts():
            fields = ["start", "end", "val", "accn", "fy", "fp", "form", "filed", "frame"]
            yield ["CIK", "Issuer", "Taxonomy", "Concept", "Measure", "Unit", *fields]
            for taxonomy, concepts in value["facts"].items():
                for concept, definition in concepts.items():
                    for unit, readings in definition["units"].items():
                        for reading in readings:
                            yield [value["cik"], value.get("entityName"), taxonomy, concept,
                                   definition.get("label"), unit, *(reading.get(key) for key in fields)]
        yield "Reported facts", facts()
    elif isinstance(value, list) and value and all(isinstance(row, dict) for row in value):
        keys = list(dict.fromkeys(key for row in value for key in row))
        if len(keys) > 256 or any(isinstance(v, (list, dict)) for row in value for v in row.values()):
            raise ValueError("Expected a flat array of records")
        yield "Records", chain([keys], ([record.get(key) for key in keys] for record in value))
    else:
        raise ValueError("Expected company facts or an array of flat records")


def extract(data, kind):
    if kind in {"html", "htm"}:
        parser = FilingText()
        parser.feed(data.decode("utf-8-sig"))
        parser.close()
        parser.flush()
        # Keep paragraph breaks together and avoid one stored row per layout element.
        def passages():
            parts, length = [], 0
            for line in parser.lines:
                if parts and length + len(line) > 1400:
                    yield ["\n".join(parts)]
                    parts, length = [], 0
                parts.append(line)
                length += len(line) + 1
            if parts:
                yield ["\n".join(parts)]
        text_rows = list(passages())
        yield "Document text", text_rows
        used = sum(len(json.dumps(row, ensure_ascii=False).encode()) for row in text_rows)
        count = len(text_rows)
        retained = []
        for _, table in sorted(parser.tables, reverse=True):
            if used + table.used > MAX_TEXT or count + len(table.grid) > MAX_ROWS:
                continue
            retained.append(table)
            used += table.used
            count += len(table.grid)
        remaining_sections = 499 - len(retained)
        for table in sorted(retained, key=lambda t: t.ordinal):
            caption = " ".join("".join(table.caption).split())[:120]
            label = f"Table {table.ordinal}" + (f" — {caption}" if caption else "")
            yield label, table.grid
            if not remaining_sections:
                continue
            readings = []
            reading_size = 0
            for reading in observations(table):
                reading_size += len(json.dumps(reading, ensure_ascii=False).encode())
                if used + reading_size > MAX_TEXT or count + len(readings) >= MAX_ROWS:
                    readings = []
                    break
                readings.append(reading)
            if len(readings) > 1:
                yield label + " (numeric readings)", readings
                count += len(readings)
                used += reading_size
                remaining_sections -= 1
    elif kind == "json":
        yield from json_tables(data)
    elif kind == "csv":
        yield "CSV", csv.reader(io.StringIO(data.decode("utf-8-sig"), newline=""), strict=True)
    elif kind == "md":
        yield "Markdown", ([line] for line in data.decode("utf-8-sig").splitlines())
    elif kind in ("pdf", "pdf-range"):
        if not data.startswith(b"%PDF-"):
            raise ValueError("Expected PDF")
        first = 1
        page_args = []
        if kind == "pdf-range":
            first, last = map(int, sys.argv[2:])
            if not 1 <= first <= last <= 500 or last - first >= 25:
                raise ValueError("Invalid PDF page range")
            page_args = ["-f", str(first), "-l", str(last)]
        result = subprocess.run(["pdftotext", "-enc", "UTF-8", "-layout", *page_args, "-", "-"],
                                input=data, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                                timeout=7, check=True)
        for number, page in enumerate(result.stdout.decode().split("\f"), first):
            if page.strip():
                yield f"Page {number}", ([line] for line in page.splitlines())
    elif kind == "xls":
        import xlrd

        book = xlrd.open_workbook(file_contents=data, on_demand=True, logfile=sys.stderr)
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


def metric_banners(text_boxes):
    """Group nearby, visually prominent values with their own metric labels."""
    def height(box):
        return box[3] - box[1]

    def center(box, axis):
        return (box[axis] + box[axis + 2]) / 2

    def overlap(first, second, axis):
        return min(first[axis + 2], second[axis + 2]) - max(first[axis], second[axis])

    labels = [box for box in text_boxes if 3 <= len(box[4]) <= 58 and re.search(r"[a-zA-Z]{3}", box[4])]
    values = [box for box in text_boxes
              if re.fullmatch(r"[$£€]?\s*[-+]?\d[\d,.]*(?:\s*(?:%|[kmbt]))?", box[4], re.I)]
    choices = []
    for value in values:
        size = height(value)
        if size < 16:
            continue
        for label in labels:
            if height(label) * 1.5 > size:
                continue
            near_side = overlap(value, label, 1) > 0
            near_column = abs(center(value, 0) - center(label, 0)) <= max(size, (label[2] - label[0]) / 2)
            if near_side and value[2] <= label[0] <= value[2] + size * 1.35:
                distance = (label[0] - value[2]) / size
            elif near_column and 0 <= label[1] - value[3] <= size * 0.6:
                distance = (label[1] - value[3]) / size + 0.25
            elif near_column and 0 <= value[1] - label[3] <= size * 0.6:
                distance = (value[1] - label[3]) / size + 0.35
            else:
                continue
            choices.append((distance, value, label))

    pairs = {}
    used_labels = set()
    for _, value, label in sorted(choices, key=lambda item: item[0]):
        if value not in pairs and label not in used_labels:
            pairs[value] = label
            used_labels.add(label)

    proposals = []
    for axis in (0, 1):
        across = 1 - axis
        ordered = sorted(pairs, key=lambda value: value[axis])
        for index, first in enumerate(ordered):
            group = [first]
            for item in ordered[index + 1:]:
                prior = group[-1]
                size = max(height(first), height(item))
                if abs(center(first, across) - center(item, across)) > size * 0.35:
                    continue
                if not 0.8 <= height(item) / height(first) <= 1.25:
                    continue
                if not 0 <= item[axis] - prior[axis + 2] <= size * 4:
                    continue
                group.append(item)
            if len(group) >= 2:
                proposals.append((axis, group))

    used_values = set()
    boxes = []
    for axis, group in sorted(proposals, key=lambda item: -len(item[1])):
        if any(value in used_values for value in group):
            continue
        used_values.update(group)
        members = group + [pairs[value] for value in group]
        top, bottom = min(box[1] for box in members), max(box[3] for box in members)
        left, right = min(box[0] for box in members), max(box[2] for box in members)
        if axis == 0:
            margin = height(group[0]) * 3
            members += [label for label in labels if left - margin <= label[0] < label[2] <= left
                        and top <= label[1] <= bottom - height(label)]
        members += [label for label in labels if top <= label[1] <= bottom - height(label)
                    and left <= label[0] and label[2] <= right]
        boxes.append((min(box[0] for box in members) - 4, top - 9, right + 4, bottom + 5))
    return boxes


def visual_regions(original, page):
    """Find bounded image, frame, and table-rule candidates in reviewer coordinates."""
    start = ["-f", str(page), "-l", str(page)]
    with tempfile.TemporaryDirectory(prefix="spark-pdf-") as directory:
        source = directory + "/source.pdf"
        with open(source, "wb") as stream:
            stream.write(original)

        def read(command):
            try:
                result = subprocess.run(command, cwd=directory, stdout=subprocess.PIPE,
                                        stderr=subprocess.DEVNULL, timeout=4, check=True)
                return result.stdout.decode("utf-8", errors="replace") if len(result.stdout) <= 8 * 1024**2 else ""
            except (OSError, subprocess.SubprocessError):
                return ""

        xml = read(["pdftohtml", "-q", "-xml", "-stdout", "-zoom", str(100 / 72), *start, source])
        svg = read(["pdftocairo", "-svg", *start, source, "-"])

    candidates = []
    page_tag = re.search(r"<page\b[^>]*>", xml)
    view = re.search(r'viewBox="0 0 ([\d.]+) ([\d.]+)"', svg)
    page_size = [float(part) for part in view.groups()] if view else []
    if not page_size and page_tag:
        dimensions = dict(re.findall(r'(width|height)="([\d.]+)"', page_tag[0]))
        if dimensions.keys() == {"width", "height"}:
            page_size = [float(dimensions[key]) * 72 / 100 for key in ("width", "height")]
    if not page_size:
        return []

    def add(kind, box, factor=100 / 72):
        x1, y1, x2, y2 = (value * factor for value in box)
        x1, y1 = max(0, x1), max(0, y1)
        x2 = min(x2, page_size[0] * 100 / 72)
        y2 = min(y2, page_size[1] * 100 / 72)
        width, height = x2 - x1, y2 - y1
        if width < 60 or height < 28 or width * height > page_size[0] * page_size[1] * (100 / 72)**2 * 0.85:
            return
        region = [int(x1), int(y1), round(width), round(height)]
        if not any(all(abs(a - b) < 5 for a, b in zip(region, item["region"])) for item in candidates):
            candidates.append({"signal": kind, "region": region})

    for image in re.findall(r"<image\b[^>]*>", xml)[:60]:
        attrs = dict(re.findall(r'(top|left|width|height)="(-?[\d.]+)"', image))
        if len(attrs) == 4:
            x, y, width, height = (float(attrs[name]) for name in ("left", "top", "width", "height"))
            if width < page_size[0] * 100 / 72 * 0.96:
                add("image", (x, y, x + width, y + height), 1)

    text_boxes, styled_boxes = [], []
    for attrs_text, label in re.findall(r"<text\b([^>]*)>(.*?)</text>", xml, re.S)[:1000]:
        attrs = dict(re.findall(r'(top|left|width|height)="(-?[\d.]+)"', attrs_text))
        if len(attrs) == 4:
            x, y, width, height = (float(attrs[name]) for name in ("left", "top", "width", "height"))
            box = (x, y, x + width, y + height, unescape(re.sub(r"<[^>]+>", "", label)).strip())
            text_boxes.append(box)
            if re.search(r"<b(?:\s|>)", label):
                styled_boxes.append(box)

    def path_coordinates(tag, values):
        xs, ys = values[::2], values[1::2]
        transform = re.search(r'transform="matrix\(([^)]+)\)"', tag)
        if transform:
            matrix = [float(part) for part in re.findall(r"-?\d+(?:\.\d+)?", transform[1])]
            if len(matrix) != 6 or abs(matrix[1]) > 0.001 or abs(matrix[2]) > 0.001:
                return None
            a, _, _, d, x, y = matrix
            xs, ys = [a * value + x for value in xs], [d * value + y for value in ys]
        elif "transform=" in tag:
            return None
        return list(zip(xs, ys))

    def straight_path(tag):
        match = re.search(r'\bd="([^"]+)"', tag)
        if not match or not re.fullmatch(r"[MLZ0-9. ,+\-]+", match[1]):
            return None
        # Poppler repeats the starting M after a closed path. Ignore that repeat.
        values = [float(part) for part in re.findall(r"-?\d+(?:\.\d+)?", match[1].split("Z")[0])]
        if len(values) not in (4, 8, 10):
            return None
        points = path_coordinates(tag, values)
        if not points:
            return None
        xs, ys = zip(*points)
        if len(set(xs)) > 2 or len(set(ys)) > 2:
            return None
        return min(xs), min(ys), max(xs), max(ys)

    horizontal, vertical, circles = [], [], []
    painted = re.sub(r"<defs\b[^>]*>.*?</defs>", "", svg, flags=re.S)
    for tag in re.findall(r"<path\b[^>]*>", painted)[:1200]:
        box = straight_path(tag)
        if not box:
            path = re.search(r'\bd="(M[^"]+)"', tag)
            if path and re.fullmatch(r"[MCZ0-9. ,+\-]+", path[1]) and path[1].count("C") == 4:
                values = [float(part) for part in re.findall(r"-?\d+(?:\.\d+)?", path[1].split("Z")[0])]
                points = path_coordinates(tag, values) if len(values) == 26 else None
                if points:
                    circle = circular_diagram(points, text_boxes)
                    if circle:
                        circles.append(circle)
            continue
        left, top, right, bottom = box
        width, height = right - left, bottom - top
        if width >= 55 and height <= 2:
            horizontal.append(box)
        elif height >= 24 and width <= 2:
            vertical.append(box)
        elif re.search(r'\bstroke(?:[:=]"?)(?!none)', tag) and ("stroke:" in tag or 'stroke="' in tag):
            add("frame", box)

    def merge_rules(rules, axis):
        merged = []
        along = 1 - axis
        for box in sorted(rules, key=lambda item: (item[axis], item[along]))[:240]:
            prior = next((item for item in merged
                          if abs(item[axis] - box[axis]) <= 1.5
                          and box[along] <= item[along + 2] + 1.5
                          and box[along + 2] >= item[along] - 1.5), None)
            if prior is None:
                merged.append(list(box))
            else:
                prior[:] = [min(prior[0], box[0]), min(prior[1], box[1]),
                            max(prior[2], box[2]), max(prior[3], box[3])]
        return merged

    horizontal, vertical = merge_rules(horizontal, 1), merge_rules(vertical, 0)
    # Group horizontal rules of similar width that share a column separator
    # or form a closely spaced run. Isolated underlines never qualify.
    runs = []
    for rule in sorted(horizontal, key=lambda box: box[1])[:160]:
        run = next((items for items in reversed(runs)
                    if 2 < rule[1] - items[-1][1] <= 40
                    and abs(rule[0] - items[0][0]) <= 6
                    and abs(rule[2] - items[0][2]) <= 6), None)
        if run is None:
            runs.append([rule])
        else:
            run.append(rule)
    for run in runs:
        left, top, right, _ = run[0]
        bottom = run[-1][3]
        crossed = any(left - 3 <= x <= right + 3 and y1 <= top + 4 and y2 >= bottom - 4
                      for x, y1, _, y2 in vertical)
        aligned_frame = sum(1 for x, y1, _, y2 in vertical
                            if (abs(x - left) <= 3 or abs(x - right) <= 3)
                            and abs(y1 - top) <= 4 and abs(y2 - bottom) <= 4) >= 2
        if aligned_frame:
            add("frame", (left, top, right, bottom))
        if len(run) >= 3 and (crossed or len(run) >= 4):
            add("table-rules", (left, top, right, bottom))
    for clip in re.findall(r"<clipPath\b[^>]*>(.*?)</clipPath>", svg, flags=re.S)[:100]:
        box = straight_path(clip)
        if not box or box[2] - box[0] < 55 or box[3] - box[1] < 55:
            continue
        x1, y1, x2, y2 = (value * 100 / 72 for value in box)
        if x1 <= 2 and y1 <= 2:
            continue
        captions = [item for item in text_boxes if abs(item[0] - x1) <= 32 and 0 <= y1 - item[3] <= 55
                    and len(item[4]) >= 12]
        legend = [item for item in text_boxes if x2 <= item[0] <= x2 + 80
                  and y1 - 6 <= item[1] <= y2 + 16 and re.search(r"\d+(?:\.\d+)?\s*%$", item[4])]
        # The percentage column can sit farther right than the legend labels.
        labels = [item for item in text_boxes if x2 <= item[0] <= x2 + 70 and y1 - 6 <= item[1] <= y2 + 16]
        if labels and not legend:
            legend = [item for item in text_boxes if x2 <= item[0] <= x2 + 185
                      and y1 - 6 <= item[1] <= y2 + 16 and re.search(r"\d+(?:\.\d+)?\s*%$", item[4])]
        if captions and len(labels) >= 2 and len(legend) >= 2:
            caption = max(captions, key=lambda item: item[3])
            add("chart-legend", (min(x1, caption[0]) - 3, caption[1] - 3,
                                 max(x2, *(item[2] for item in legend)) + 4,
                                 max(y2, *(item[3] for item in labels + legend)) + 4), 1)
        elif box[2] - box[0] >= 90 and box[3] - box[1] >= 55:
            add("vector-clip", box)

    for banner in metric_banners(text_boxes):
        add("metric-banner", banner, 1)
    for box in column_grids(text_boxes):
        if not any(box_coverage(box, item["region"]) > 0.25 for item in candidates
                   if item["signal"] == "chart-legend"):
            add("column-grid", box, 1)
    for bounds, labels in circles:
        count = len(candidates)
        add("circular-diagram", bounds, 1)
        if len(candidates) > count:
            candidates[-1]["labels"] = labels
    for image in [candidate["region"] for candidate in candidates if candidate["signal"] == "image"]:
        if any(bounds[0] <= image[0] + image[2] / 2 <= bounds[2]
               and bounds[1] <= image[1] + image[3] / 2 <= bounds[3] for bounds, _ in circles):
            continue
        diagram = labelled_diagram(image, text_boxes)
        if diagram:
            bounds, labels = diagram
            count = len(candidates)
            add("labelled-diagram", bounds, 1)
            if len(candidates) > count:
                candidates[-1]["labels"] = labels
    for box, heading, body in paragraph_regions(text_boxes):
        if any(box_coverage((left, top, left + width, top + height),
                            (box[0], box[1], box[2] - box[0], box[3] - box[1])) >= 0.85
               for left, top, width, height in (item["region"] for item in candidates if item["signal"] == "column-grid")):
            continue
        count = len(candidates)
        add("text-block", box, 1)
        if len(candidates) > count:
            candidates[-1].update(labels=[heading] if heading else [], text=body[:4000])
    for box, heading in standalone_headings(text_boxes, styled_boxes, candidates):
        count = len(candidates)
        add("text-block", box, 1)
        if len(candidates) > count:
            candidates[-1]["labels"] = [heading]

    for candidate in candidates:
        if candidate["signal"] not in ("image", "vector-clip", "frame"):
            continue
        x, y, width, height = candidate["region"]
        contained = [box for box in text_boxes if x <= box[0] and box[2] <= x + width
                     and y <= box[1] and box[3] <= y + height and len(box[4].split()) >= 3]
        candidate["imageOnly"] = len(set(contained)) < 2
    return candidates[:32]


def box_coverage(box, region):
    """Return the fraction of a region covered by a box."""
    left, top, width, height = region
    horizontal = max(0, min(box[2], left + width) - max(box[0], left))
    vertical = max(0, min(box[3], top + height) - max(box[1], top))
    return horizontal * vertical / max(1, width * height)


def column_grids(text_boxes):
    """Locate repeated text or numeric columns, including sparse table rows."""
    bands = []
    for box in sorted(set(text_boxes), key=lambda item: (item[1], item[0])):
        if not box[4] or box[3] - box[1] > 24:
            continue
        if not bands or box[1] - bands[-1][0][1] > 3:
            bands.append([])
        bands[-1].append(box)

    def anchors(box):
        return (box[0], (box[0] + box[2]) / 2, box[2])

    def align(first, second):
        return min(abs(a - b) for a, b in zip(anchors(first), anchors(second))) <= 10

    def spaced(band):
        ordered = sorted(band, key=lambda item: item[0])
        return [box for index, box in enumerate(ordered)
                if index == 0 or box[0] - ordered[index - 1][0] >= 19]

    groups = []
    for band in bands:
        cells = spaced(band)
        if len(cells) < 3 or cells[-1][0] - cells[0][0] < 125:
            continue
        top = band[0][1]
        prior = next((group for group in reversed(groups)
                      if top - group[-1][0][1] <= 54
                      and sum(any(align(cell, other) for other in group[0]) for cell in cells) >= 3), None)
        if prior is not None:
            prior.append(cells)
        else:
            groups.append([cells])

    regions = []
    for group in groups:
        if len(group) < 3:
            continue
        cells = [cell for row in group for cell in row]
        left, top = min(box[0] for box in cells), min(box[1] for box in cells)
        right, bottom = max(box[2] for box in cells), max(box[3] for box in cells)
        # Include stacked column captions immediately above the first aligned row.
        for band in reversed(bands):
            if not top - 66 <= band[0][1] < top:
                continue
            header = [box for box in band if left - 8 <= box[0] and box[2] <= right + 12]
            aligned = [box for box in header if any(align(box, cell) for cell in cells)]
            if len(aligned) >= 2 or any(top - box[3] <= 8 and box[0] > left + 25 for box in aligned):
                top = min(top, band[0][1])
        if any(top <= band[0][1] <= top + 75 and len(spaced(band)) >= 8 for band in bands):
            stacked = [box[1] for box in text_boxes if top - 28 <= box[1] < top
                       and left + 25 < box[0] and box[2] <= right
                       and box[4] and len(box[4].split()) <= 3]
            top = min([top] + stacked)
        for band in bands:
            if not bottom - 2 <= band[0][1] <= bottom + 22:
                continue
            tail = [box for box in spaced(band) if left - 8 <= box[0] and box[2] <= right + 12]
            if len(tail) >= 3 and sum(any(align(box, cell) for cell in cells) for box in tail) >= 3:
                bottom = max(bottom, *(box[3] for box in tail))
        min_columns = max(4, round(max(len(row) for row in group) * 0.7))
        for band in bands:
            if not bottom <= band[0][1] <= bottom + 62:
                continue
            tail = [box for box in spaced(band) if left - 8 <= box[0] and box[2] <= right + 12]
            if (len(tail) >= min_columns and abs(tail[0][0] - left) <= 12
                    and tail[-1][2] - tail[0][0] >= (right - left) * 0.8
                    and sum(any(align(box, cell) for cell in cells) for box in tail) >= min_columns):
                bottom = max(bottom, *(box[3] for box in tail))
        regions.append((left - 4, top - 4, right + 4, bottom + 4))
    kept = []
    for box in sorted(regions, key=lambda item: -(item[2] - item[0]) * (item[3] - item[1])):
        if any(box_coverage(outer, (box[0], box[1], box[2] - box[0], box[3] - box[1])) >= 0.85 for outer in kept):
            continue
        kept.append(box)
    return kept


def standalone_headings(text_boxes, styled_boxes, candidates):
    """Keep prominent callouts that are separated from their body or have none."""
    heights = sorted(box[3] - box[1] for box in text_boxes if len(box[4].split()) >= 4)
    if not heights:
        return
    body_height = heights[len(heights) // 2]
    groups = []
    for line in sorted(set(styled_boxes), key=lambda box: (box[1], box[0])):
        x, y, right, bottom, label = line
        size = bottom - y
        if size < body_height * 1.22 or not re.search(r"[A-Za-z]{3,}", label):
            continue
        if any(left <= x + 2 and top <= y + 2 and right <= left + width + 2 and bottom <= top + height + 2
               for left, top, width, height in (candidate["region"] for candidate in candidates
                                                if not candidate.get("imageOnly") and candidate["signal"] != "image")):
            continue
        prior = next((group for group in reversed(groups) if abs(x - group[0][0]) <= 10
                      and -size * 0.25 <= y - group[-1][3] <= size * 0.5
                      and abs(size - (group[-1][3] - group[-1][1])) <= 3), None)
        if prior is not None:
            prior.append(line)
        else:
            groups.append([line])
    for group in groups:
        label = " ".join(box[4] for box in group)
        if len(label.split()) < 4 or (len(group) == 1 and group[0][3] - group[0][1] < body_height * 1.55):
            continue
        yield (min(box[0] for box in group) - 3, group[0][1] - 5,
               max(box[2] for box in group) + 3, group[-1][3] + 5), label


def circular_diagram(points, text_boxes):
    """Recognise an enclosing four-arc circle with labels inside the curve."""
    endpoints = points[::3]
    if len(endpoints) != 5 or max(abs(a - b) for a, b in zip(endpoints[0], endpoints[-1])) > 1:
        return None
    xs, ys = zip(*endpoints)
    width, height = max(xs) - min(xs), max(ys) - min(ys)
    if min(width, height) < 100 or not 0.8 <= width / height <= 1.25:
        return None
    center_x, center_y = (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2
    cardinal = [((x - center_x) * 2 / width, (y - center_y) * 2 / height) for x, y in endpoints[:-1]]
    if len({(round(x), round(y)) for x, y in cardinal
            if min(abs(x), abs(y)) <= 0.08 and max(abs(x), abs(y)) >= 0.92}) != 4:
        return None
    scale = 100 / 72
    center_x, center_y, rx, ry = center_x * scale, center_y * scale, width * scale / 2, height * scale / 2

    def inside(box):
        return all(((x - center_x) / rx)**2 + ((y - center_y) / ry)**2 <= 1.04
                   for x in (box[0], box[2]) for y in (box[1], box[3]))

    labels = sorted({box for box in text_boxes if inside(box) and 1 <= len(box[4].split()) <= 6
                     and re.search(r"[a-zA-Z]{3}", box[4])}, key=lambda box: (box[1], box[0]))
    quadrants = {(box[0] + box[2] > center_x * 2, box[1] + box[3] > center_y * 2) for box in labels}
    if len(labels) < 6 or len(quadrants) < 3:
        return None
    top, bottom = center_y - ry, center_y + ry
    label_heights = sorted(box[3] - box[1] for box in labels)
    heading_height = 1.2 * label_heights[len(labels) // 2]
    outside = [box for box in text_boxes if not inside(box)
               and abs((box[0] + box[2]) / 2 - center_x) <= rx * 0.55
               and (0 <= top - box[3] <= ry * 0.25 or 0 <= box[1] - bottom <= ry * 0.25)
               and box[3] - box[1] >= heading_height and box[2] - box[0] <= 2.7 * rx
               and re.search(r"[a-zA-Z]{3}", box[4])]
    bounds = (min([center_x - rx] + [box[0] - 4 for box in outside]),
              min([top] + [box[1] - 4 for box in outside]),
              max([center_x + rx] + [box[2] + 4 for box in outside]),
              max([bottom] + [box[3] + 4 for box in outside]))
    return bounds, [box[4] for box in labels + outside]


def labelled_diagram(region, text_boxes):
    """Join a diagram's image with separate PDF labels around its perimeter."""
    x, y, width, height = region
    right, bottom = x + width, y + height
    if min(width, height) < 100:
        return None
    distance = min(100, min(width, height) * 0.32)
    sides = [[], [], [], []]
    for box in text_boxes:
        left, top, end, base, label = box
        if not 1 <= len(label.split()) <= 6 or not re.search(r"[a-zA-Z]{3}", label):
            continue
        if top < bottom + 12 and base > y - 12:
            if x - distance <= end <= x + 5 and left >= x - distance * 1.55:
                sides[0].append(box)
            elif right - 5 <= left <= right + distance and end <= right + distance * 1.55:
                sides[1].append(box)
        if left < right and end > x:
            if y - distance <= base <= y + 5:
                sides[2].append(box)
            elif bottom - 5 <= top <= bottom + distance:
                sides[3].append(box)
    if sum(bool(side) for side in sides) < 3:
        return None
    labels = sorted({box for side in sides for box in side}, key=lambda box: (box[1], box[0]))
    if len(labels) < 6:
        return None
    return (min(x, *(box[0] for box in labels)) - 4, min(y, *(box[1] for box in labels)) - 4,
            max(right, *(box[2] for box in labels)) + 4, max(bottom, *(box[3] for box in labels)) + 4), [
                box[4] for box in labels]


def paragraph_regions(text_boxes):
    """Find prose columns and attach a nearby larger heading to each block."""
    groups = []
    for line in sorted(set(text_boxes), key=lambda box: (box[1], box[0])):
        word_count = len(re.findall(r"[A-Za-z]{2,}", line[4]))
        if not word_count:
            continue
        size = line[3] - line[1]
        group = next((items for items in reversed(groups)
                      if abs(items[0][0] - line[0]) <= 11
                      and 0.85 <= (items[0][3] - items[0][1]) / max(size, 1) <= 1.16
                      and -2 <= line[1] - items[-1][3] <= size *
                      (0.5 if len(items[-1][4].split()) < 3 else 1.1)), None)
        if group is None and word_count >= 3:
            groups.append([line])
        elif group is not None and (word_count >= 3 or line[1] - group[-1][3] <= size * 0.5):
            group.append(line)

    for group in groups:
        if len(group) < 2:
            continue
        left, top = group[0][:2]
        right = max(line[2] for line in group)
        size = group[0][3] - top
        headings = [line for line in text_boxes if left - 8 <= line[0] < right
                    and line[2] <= right + 25 and line[3] - line[1] >= size * 1.35
                    and 0 <= top - line[3] <= size * 3.5 and re.search(r"[a-zA-Z]{3}", line[4])]
        heading = []
        if headings:
            closest = max(headings, key=lambda line: line[3])
            heading = sorted({line for line in text_boxes if abs(line[0] - closest[0]) <= 8
                              and line[2] <= right + 25 and line[3] <= closest[3]
                              and closest[1] - line[3] <= 6
                              and closest[3] - line[1] <= (closest[3] - closest[1]) * 2.2
                              and abs((line[3] - line[1]) - (closest[3] - closest[1])) <= 3
                              and re.search(r"[a-zA-Z]{3}", line[4])}, key=lambda line: line[1])
        total_words = sum(len(line[4].split()) for line in group)
        if (len(group) < 4 or total_words < 25) and (not heading or total_words < 8):
            continue
        box = (left - 3, min(line[1] for line in heading + group) - 3,
               max(line[2] for line in heading + group) + 3, group[-1][3] + 3)
        yield box, " ".join(line[4] for line in heading), " ".join(line[4] for line in group)


class ReviewDocument(FilingText):
    """Render inert, paged source HTML and locate cells using the extraction grid."""
    tags = set("article section main aside header footer h1 h2 h3 h4 h5 h6 p div span b strong i em u sup sub small br hr blockquote ul ol li dl dt dd pre table colgroup col caption thead tbody tfoot tr th td".split())
    length = r"(?:0|(?:[0-9]{1,3}|1[0-9]{3})(?:[.]\d{1,4})?(?:pt|px|em|rem|%|in|cm|mm))"
    color = r"(?:#[0-9a-f]{3,8}|transparent|black|white|navy|gray|blue|red|green|silver)"
    border = rf"(?:none|0|{length} (?:solid|dotted|dashed|double)(?: {color})?)"
    css = {
        "text-align": r"left|right|center|justify", "font-weight": r"bold|normal|[1-9]00",
        "font-style": r"italic|normal", "text-decoration": r"none|underline|line-through",
        "color": color, "background-color": color, "font-size": length,
        "font-family": r"""[a-z0-9 '"_,.-]{1,100}""",
        "vertical-align": r"top|bottom|middle|baseline|super|sub",
        "line-height": rf"{length}|normal|[0-3](?:[.]\d{{1,3}})?",
        "white-space": r"normal|nowrap|pre|pre-wrap|pre-line",
        "border-collapse": r"collapse|separate", "table-layout": r"fixed|auto",
        "display": r"block|inline|inline-block|inline-table|table",
        "width": length, "max-width": length, "height": length, "min-width": length,
    }
    for prop in ("padding", "margin"):
        css[prop] = rf"{length}(?: {length}){{0,3}}"
        for side in ("left", "right", "top", "bottom"):
            css[prop + "-" + side] = length
    for prop in ("border", "border-left", "border-right", "border-top", "border-bottom"):
        css[prop] = border
    css = {key: re.compile(pattern, re.I) for key, pattern in css.items()}

    @classmethod
    @lru_cache(maxsize=2048)
    def declarations(cls, value, positioned=False):
        result = []
        for decl in value.split(";"):
            key, _, val = decl.partition(":")
            key, val = key.strip().lower(), val.strip()
            if key in cls.css and cls.css[key].fullmatch(val):
                result.append(key + ":" + val)
            elif positioned:
                if ((key == "--position" and val in {"absolute", "relative", "static"})
                        or (key == "position" and val in {"absolute", "relative", "static", "var(--position)"})
                        or (key in {"left", "right", "top", "bottom"} and re.fullmatch(cls.length, val.lstrip("-")) and not val.startswith("--"))):
                    result.append(key + ":" + val)
        return ";".join(result)

    def stylesheet(self, value):
        # Only simple element/class/id selectors and the same inert declarations as inline styles.
        value = re.sub(r"/\*.*?\*/", "", value, flags=re.S)
        selector = r"(?:[a-zA-Z][a-zA-Z0-9-]*)?(?:[.#][a-zA-Z_][\w-]*)*"
        for selectors, body in re.findall(r"([^{}]+)\{([^{}]*)\}", value):
            declarations = self.declarations(body[:4096])
            for group in selectors.split(","):
                parts = group.split()
                if declarations and 0 < len(parts) <= 5 and all(re.fullmatch(selector, part) for part in parts):
                    safe = re.sub(r"([.#])", r"\1pub-", " ".join(parts))
                    rule = safe + "{" + declarations + "}"
                    if self.style_size + len(rule) <= 64000:
                        self.rules.append(rule)
                        self.style_size += len(rule)

    def __init__(self, fingerprint, ordinal, row):
        super().__init__()
        self.fingerprint, self.ordinal, self.wanted_row = fingerprint, ordinal, row
        self.matches = []
        self.rules, self.style_size = [], 0
        self.pages, self.parts_html, self.open_tags = [], [], []
        self.size = 0
        self.passage, self.length, self.passage_page = 1, 0, None
        self.pending_text = []
        self.canvas_depth = None

    def emit(self, fragment):
        self.parts_html.append(fragment)
        self.size += len(fragment)

    def finish_page(self):
        ending = "".join("</" + tag + ">" for tag, _ in reversed(self.open_tags))
        self.pages.append(zlib.compress(("".join(self.parts_html) + ending).encode(), 1))
        self.parts_html = [opening for _, opening in self.open_tags]
        self.size = 0

    def flush(self):
        line = " ".join("".join(self.parts).split())
        if line:
            if self.length and self.length + len(line) > 1400:
                self.passage += 1
                self.length = 0
            self.length += len(line) + 1
            if self.passage == self.wanted_row and self.passage_page is None:
                self.passage_page = self.pending_text[0][0] if self.pending_text else len(self.pages)
            for page, index in self.pending_text:
                if page == len(self.pages):
                    self.parts_html[index] = f'<span data-p="{self.passage}">'
        self.pending_text.clear()
        super().flush()

    def handle_starttag(self, tag, attrs):
        super().handle_starttag(tag, attrs)
        if self.suppressed or tag not in self.tags:
            return
        attr = dict(attrs)
        inline = (attr.get("style") or "")[:4096]
        starts_canvas = False
        if self.canvas_depth is None and tag in {"div", "article", "section"} and "relative" in inline.lower():
            declarations = dict(item.split(":", 1) for item in self.declarations(inline, True).split(";") if item)
            starts_canvas = (declarations.get("position") == "relative"
                             and all(re.fullmatch(r"[1-9]\d{1,3}(?:\.\d+)?(?:px|pt)", declarations.get(key, ""))
                                     for key in ("width", "height")))
        # Reopening a fixed-size page wrapper mid-page duplicates its full height.
        between_pages = self.canvas_depth is None and not self.pending_text and not self.table_stack
        if starts_canvas and between_pages and self.size > 1024:
            self.finish_page()
        elif (self.canvas_depth is None and self.size > (180000 if self.table_stack else 64000)
              and tag in self.boundaries and not self.pending_text
              and not any(t in {"td", "th"} for t, _ in self.open_tags)):
            self.finish_page()
        if starts_canvas:
            self.canvas_depth = len(self.open_tags)
        styles = self.declarations(inline, self.canvas_depth is not None)
        attributes = (' style="' + escape(styles, quote=True) + '"') if styles else ""
        for name in ("id", "class"):
            tokens = [s for s in (attr.get(name) or "").split()[:12] if re.fullmatch(r"[a-zA-Z_][\w-]{0,64}", s)]
            if tokens:
                attributes += ' ' + name + '="' + " ".join("pub-" + t for t in tokens) + '"'
        if tag in {"col", "colgroup"} and re.fullmatch(r"[1-9][0-9]?", attr.get("span") or ""):
            attributes += ' span="' + attr["span"] + '"'
        table = self.table_stack[-1] if self.table_stack else None
        if tag == "table" and table:
            table.anchor_page = len(self.pages)
            attributes += f' data-table="{table.ordinal}"'
        if tag in {"td","th"} and table and not table.invalid and table.cell is not None:
            col = table.column
            while col in table.row:
                col += 1
            row = len(table.grid) + 1
            if row == self.wanted_row:
                table.anchor_page = len(self.pages)
            attributes += (f' data-t="{table.ordinal}" data-r="{row}" data-c="{col+1}"'
                           f' colspan="{min(256,table.width)}" rowspan="{min(256,table.height)}"')
        opening = "<" + tag + attributes + ">"
        self.emit(opening)
        if tag not in {"br","hr","col"} and len(self.open_tags) < 256:
            self.open_tags.append((tag, opening))

    def handle_endtag(self, tag):
        if not self.suppressed:
            if tag == "table" and self.table_stack and self.table_stack[-1] and self.fingerprint:
                table = self.table_stack[-1]
                table.end("tr")
                if not table.invalid:
                    encoded = json.dumps(table.grid, ensure_ascii=False, separators=(",", ":")).encode()
                    if hashlib.sha256(encoded).hexdigest() == self.fingerprint:
                        self.matches.append((table.ordinal, table.anchor_page))
            if tag in self.tags:
                for i in range(len(self.open_tags)-1, -1, -1):
                    if self.open_tags[i][0] == tag:
                        for name, _ in reversed(self.open_tags[i:]):
                            self.emit("</" + name + ">")
                        del self.open_tags[i:]
                        if self.canvas_depth is not None and i <= self.canvas_depth:
                            self.canvas_depth = None
                        break
        super().handle_endtag(tag)

    def handle_data(self, data):
        if self.suppressed in (["head", "style"], ["style"]) and self.style_size < 64000:
            self.stylesheet(data[:128000])
        super().handle_data(data)
        if not self.suppressed:
            if not self.fingerprint and data.strip():
                self.pending_text.append((len(self.pages),len(self.parts_html)))
                self.emit("<span>")
                self.emit(escape(data))
                self.emit("</span>")
            else:
                self.emit(escape(data))

    def result(self, requested_page):
        self.flush()
        self.finish_page()
        matched = next((m for m in self.matches if m[0] == self.ordinal), None)
        if not matched and len(self.matches) == 1:
            matched = self.matches[0]
        anchor = matched[1] if matched else self.passage_page if not self.fingerprint else None
        if requested_page == -2:
            # Send bounded, inert fragments together. Scrolling then needs no new parse or network read.
            pattern = (rb'data-t="%d" data-r="(\d+)"' % matched[0] if matched else rb'data-p="(\d+)"')
            fragments = []
            for compressed in self.pages:
                rows = [int(row) for row in re.findall(pattern, zlib.decompress(compressed))]
                fragments.append({"data": base64.b64encode(compressed).decode("ascii"),
                                  "first": min(rows) if rows else None, "last": max(rows) if rows else None})
            return {"stylesheet": "".join(self.rules), "anchor": anchor,
                    "table": matched[0] if matched else None, "fragments": fragments}
        page = requested_page if requested_page >= 0 else anchor or 0
        if page >= len(self.pages):
            raise ValueError("Invalid document position")
        return {"stylesheet": "".join(self.rules), "markup": zlib.decompress(self.pages[page]).decode(), "page":page,
                "pages":len(self.pages),"anchor":anchor,"table":matched[0] if matched else None}


if sys.argv[1] == "html-document":
    fingerprint, ordinal, row, page = sys.argv[2:]
    document = ReviewDocument(fingerprint, int(ordinal), int(row))
    document.feed(read_original().decode("utf-8-sig"))
    document.close()
    json.dump(document.result(int(page)), sys.stdout, ensure_ascii=False)
    sys.exit()

if sys.argv[1] == "pdf-info":
    data = read_original()
    if not data.startswith(b"%PDF-"):
        raise ValueError("Expected PDF")
    result = subprocess.run(["pdfinfo", "-"], input=data, stdout=subprocess.PIPE,
                            stderr=subprocess.DEVNULL, timeout=7, check=True)
    pages = re.search(rb"^Pages:\s+(\d+)\s*$", result.stdout, re.MULTILINE)
    if not pages or int(pages[1]) < 1:
        raise ValueError("Invalid PDF page count")
    json.dump({"pages": int(pages[1])}, sys.stdout)
    sys.exit()

if sys.argv[1] == "pdf-layout":
    page = int(sys.argv[2])
    if not 1 <= page <= 500:
        raise ValueError("Invalid PDF page")
    original = read_original()
    args = ["pdftotext", "-enc", "UTF-8", "-f", str(page), "-l", str(page)]

    def read_page(mode):
        return subprocess.run(args + [mode, "-", "-"], input=original, stdout=subprocess.PIPE,
                              stderr=subprocess.DEVNULL, check=True, timeout=5).stdout

    physical = read_page("-layout").decode().split("\f")[0].splitlines()
    words = []
    # Poppler can emit PDF control characters verbatim in otherwise valid XML.
    bbox_xml = read_page("-bbox-layout").decode("utf-8")
    bbox_xml = re.sub(r"[^\x09\x0a\x0d\x20-\ud7ff\ue000-\ufffd\U00010000-\U0010ffff]", "", bbox_xml)
    for word in ET.fromstring(bbox_xml).findall(".//{*}word"):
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
    result = {"rows": layout}
    if sys.argv[3:] == ["geometry"]:
        result["regions"] = visual_regions(original, page)
    json.dump(result, sys.stdout, ensure_ascii=False)
    sys.exit()

if sys.argv[1] == "pdf-text-region":
    page, x, y, width, height = map(int, sys.argv[2:])
    if not 1 <= page <= 500 or not (0 <= x < 1600 and 0 <= y < 1600 and
                                    8 <= width <= 1600-x and 8 <= height <= 1600-y):
        raise ValueError("Invalid PDF text region")
    args = ["pdftotext", "-enc", "UTF-8", "-layout", "-r", "100", "-f", str(page),
            "-l", str(page), "-x", str(x), "-y", str(y), "-W", str(width), "-H", str(height), "-", "-"]
    result = subprocess.run(args, input=read_original(),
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
    original = read_original()
    image = subprocess.run(args + ["-", "-"], input=original, stdout=subprocess.PIPE,
                           stderr=subprocess.DEVNULL, check=True, timeout=8).stdout
    if not image.startswith(b"\x89PNG") or len(image) > 2 * 1024**2:
        raise ValueError("PDF image exceeds limit")
    json.dump({"png": base64.b64encode(image).decode()}, sys.stdout)
    sys.exit()

sections = []
count = size = 0
kind = sys.argv[1]
for label, grid in extract(read_original(), kind):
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
