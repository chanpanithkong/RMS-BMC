"""List every user-facing server message as a template, and report which have no Khmer translation yet.

Usage (from backend/):
    python -m scripts.i18n_messages            # untranslated templates
    python -m scripts.i18n_messages --all      # every template

Messages come from exception calls (AppError and subclasses, Forbidden, NotFound…). Values inserted at run time
become numbered placeholders {0}, {1}… in the order they appear; app/i18n/km.py uses the same templates as keys.
"""
import ast
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parents[1] / "app"
CODE_FIRST = {"AppError", "BusinessRuleError", "Conflict", "RateLimited"}  # (code, message, ...)
MESSAGE_FIRST = {"Forbidden", "Unauthorized"}  # (message, code=...)


def template(node: ast.AST) -> str | None:
    if isinstance(node, ast.Constant) and isinstance(node.value, str):
        return node.value
    if isinstance(node, ast.JoinedStr):
        out, n = [], 0
        for part in node.values:
            if isinstance(part, ast.Constant):
                out.append(str(part.value).replace("{", "{{").replace("}", "}}"))
            else:
                out.append("{%d}" % n)
                n += 1
        return "".join(out)
    return None


def collect() -> set[str]:
    found: set[str] = set()
    for path in ROOT.rglob("*.py"):
        tree = ast.parse(path.read_text(encoding="utf-8"))
        for node in ast.walk(tree):
            if not isinstance(node, ast.Call):
                continue
            name = node.func.id if isinstance(node.func, ast.Name) else node.func.attr if isinstance(node.func, ast.Attribute) else None
            arg = None
            if name in CODE_FIRST and len(node.args) >= 2:
                arg = node.args[1]
            elif name in MESSAGE_FIRST and node.args:
                arg = node.args[0]
            elif name == "NotFound" and node.args:
                t = template(node.args[0])
                if t:
                    found.add(f"{t} not found.")
                continue
            if arg is not None and (t := template(arg)):
                found.add(t)
    # Messages built into the error handlers and helpers
    found |= {"Some fields are invalid.", "This change conflicts with existing data.", "Record not found.", "You don't have permission to do this.",
              "Sign in to continue.", "Your role doesn't include {0}."}
    return found


if __name__ == "__main__":
    from app.i18n.km import MESSAGES

    msgs = sorted(collect())
    todo = msgs if "--all" in sys.argv else [m for m in msgs if m not in MESSAGES]
    for m in todo:
        print(m)
    print(f"# {len(todo)} of {len(msgs)} templates", file=sys.stderr)
