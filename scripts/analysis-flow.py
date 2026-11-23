"""Bounded static flow inspection. Never imports or executes the inspected script."""
import ast


def inspect_flow(source):
    tree = ast.parse(source)
    function = next((node for node in tree.body if isinstance(node, ast.FunctionDef) and node.name == 'analyse'), None)
    if function is None:
        raise ValueError('Define analyse(inputs, parameters) to inspect its flow')
    count = 0

    def text(node, limit=240):
        return ast.unparse(node)[:limit]

    def step(node, kind, label, detail='', **branches):
        nonlocal count
        count += 1
        if count > 100:
            raise ValueError('Flow inspection supports at most 100 operations')
        return dict(id=str(count), line=node.lineno, endLine=node.end_lineno, kind=kind,
                    label=label[:120], detail=detail[:600], **branches)

    def expression(node, returning=False, depth=0):
        if isinstance(node, (ast.ListComp, ast.DictComp, ast.SetComp, ast.GeneratorExp)):
            result = [step(node, 'transform', 'Build output fields' if returning else 'Build values',
                           text(node.elt if hasattr(node, 'elt') else node.value, 600))]
            for generator in reversed(node.generators):
                for condition in reversed(generator.ifs):
                    result = [step(condition, 'filter', 'Keep matching rows', text(condition), body=result)]
                result = [step(node, 'loop', 'For each ' + text(generator.target, 50),
                               'From ' + text(generator.iter), body=result)]
            if returning:
                result.append(step(node, 'return', 'Return output rows'))
            return result
        return [step(node, 'return' if returning else 'transform', 'Return output' if returning else 'Calculate', text(node, 600))]

    def block(nodes, depth=0):
        if depth > 8:
            raise ValueError('Flow inspection supports at most eight nested blocks')
        result = []
        for node in nodes:
            if isinstance(node, ast.Expr) and isinstance(node.value, ast.Constant) and isinstance(node.value.value, str):
                continue
            if isinstance(node, ast.If):
                result.append(step(node, 'condition', 'If ' + text(node.test, 100), text(node.test),
                                   body=block(node.body, depth+1), otherwise=block(node.orelse, depth+1)))
            elif isinstance(node, (ast.For, ast.AsyncFor, ast.While)):
                label = 'While ' + text(node.test, 100) if isinstance(node, ast.While) else 'For each ' + text(node.target, 60)
                detail = text(node.test) if isinstance(node, ast.While) else 'From ' + text(node.iter)
                result.append(step(node, 'loop', label, detail, body=block(node.body, depth+1), otherwise=block(node.orelse, depth+1)))
            elif isinstance(node, (ast.With, ast.AsyncWith)):
                result.append(step(node, 'context', 'Within context', ', '.join(text(item.context_expr) for item in node.items), body=block(node.body, depth+1)))
            elif isinstance(node, ast.Try):
                result.append(step(node, 'condition', 'Try', body=block(node.body, depth+1),
                                   otherwise=[step(handler, 'condition', 'On ' + (text(handler.type) if handler.type else 'error'), body=block(handler.body, depth+1)) for handler in node.handlers],
                                   after=block(node.orelse + node.finalbody, depth+1)))
            elif isinstance(node, ast.Return):
                result.extend(expression(node.value, True, depth) if node.value else [step(node, 'return', 'Return')])
            elif isinstance(node, (ast.Assign, ast.AnnAssign, ast.AugAssign)):
                targets = node.targets if isinstance(node, ast.Assign) else [node.target]
                value = getattr(node, 'value', None)
                names = ', '.join(text(target, 45) for target in targets)
                result.append(step(node, 'transform', 'Set ' + names, text(value, 600) if value else '',
                                   **({'body': expression(value, depth=depth)} if isinstance(value, (ast.ListComp, ast.DictComp, ast.SetComp)) else {})))
            elif isinstance(node, (ast.Import, ast.ImportFrom)):
                result.append(step(node, 'setup', 'Load library', text(node)))
            elif isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
                result.append(step(node, 'setup', 'Define ' + node.name, 'Definition; see code for implementation'))
            else:
                result.append(step(node, 'operation', type(node).__name__, text(node, 600)))
        return result

    setup = [step(node, 'setup', 'Load library' if isinstance(node, (ast.Import, ast.ImportFrom)) else 'Define ' + node.name,
                  text(node, 240) if isinstance(node, (ast.Import, ast.ImportFrom)) else 'Helper definition; see code')
             for node in tree.body if node is not function and isinstance(node, (ast.Import, ast.ImportFrom, ast.FunctionDef, ast.ClassDef))]
    # Module-level executable statements are shown, never evaluated.
    setup += block([node for node in tree.body if node is not function and not isinstance(node, (ast.Import, ast.ImportFrom, ast.FunctionDef, ast.ClassDef))])
    return dict(format=1, static=True, steps=setup + block(function.body), operationCount=count)
