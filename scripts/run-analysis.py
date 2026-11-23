"""Untrusted analysis execution. Container isolation, not Python filtering, is the boundary."""
import contextlib
import copy
import io
import json
import resource
import sys
sys.path.insert(0, "/opt/sparks")
from analysis_flow import inspect_flow
resource.setrlimit(resource.RLIMIT_CPU, (50, 50))
resource.setrlimit(resource.RLIMIT_FSIZE, (16 * 1024**2, 16 * 1024**2))
resource.setrlimit(resource.RLIMIT_CORE, (0, 0))

class BoundedLog(io.TextIOBase):
    def __init__(self):
        self.value = ""
    def write(self, text):
        self.value = (self.value + str(text))[-4000:]
        return len(text)

log = BoundedLog()
try:
    data = sys.stdin.buffer.read(12 * 1024**2 + 1)
    if len(data) > 12 * 1024**2:
        raise ValueError("Analysis input exceeds 12 MB")
    job = json.loads(data)
    if job.get("operation") == "flow":
        sys.stdout.write(json.dumps({"rows": [], "flow": inspect_flow(job["source"])}))
        sys.exit(0)
    if job.get("operation") == "check":
        results = []
        for check in job["checks"]:
            namespace = {"__name__": "__spark_analysis__"}
            inputs = copy.deepcopy(check["inputs"])
            for name, table in inputs.items():
                for index, row in enumerate(table):
                    row.setdefault("id", "example:" + check["id"] + ":" + name + ":" + str(index+1))
                    row.setdefault("source", {"example": check["id"], "row": index+1})
            try:
                with contextlib.redirect_stdout(log), contextlib.redirect_stderr(log):
                    exec(compile(job["source"], "analysis.py", "exec"), namespace)
                    actual = namespace["analyse"](inputs, copy.deepcopy(job["parameters"]))
                if not isinstance(actual, list) or len(actual) > 50:
                    raise ValueError("An acceptance example returned more than 50 rows or an invalid table")
                json.dumps(actual, allow_nan=False)
                results.append({"id": check["id"], "actual": actual})
            except Exception as error:
                results.append({"id": check["id"], "error": type(error).__name__ + ": " + str(error)[:1000]})
        output = json.dumps({"rows": results}, allow_nan=False)
        if len(output.encode()) > 8 * 1024**2:
            raise ValueError("Acceptance output exceeds 8 MB")
        sys.stdout.write(output)
        sys.exit(0)
    namespace = {"__name__": "__spark_analysis__"}
    with contextlib.redirect_stdout(log), contextlib.redirect_stderr(log):
        exec(compile(job["source"], "analysis.py", "exec"), namespace)
        if not callable(namespace.get("analyse")):
            raise ValueError("Define analyse(inputs, parameters) and return a list of row dictionaries")
        rows = namespace["analyse"](job["inputs"], job["parameters"])
    if not isinstance(rows, list) or len(rows) > 10000:
        raise ValueError("Return at most 10000 rows as a list of dictionaries")
    output = json.dumps({"rows": rows, "log": log.value}, allow_nan=False)
    if len(output.encode()) > 8 * 1024**2:
        raise ValueError("Analysis output exceeds 8 MB")
    sys.stdout.write(output)
except Exception as error:
    # Error text/log are returned only to the initiating editor, never server logs.
    sys.stdout.write(json.dumps({"error": type(error).__name__ + ": " + str(error)[:2000], "log": log.value}))
    sys.exit(1)
