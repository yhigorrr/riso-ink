import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import ts from "typescript";

const root = path.resolve(import.meta.dirname, "..");
const { values } = parseArgs({
    options: {
        max: { type: "string", default: "0" },
        labels: { type: "boolean" },
        list: { type: "boolean" },
    },
});
const max = Number(values.max);

const read = (file) => readFileSync(path.join(root, file), "utf8");
const isPackage = Boolean(JSON.parse(read("package.json")).exports);
const generated = existsSync(path.join(root, ".prettierignore"))
    ? read(".prettierignore")
          .split(/\r?\n/)
          .filter((line) => line && !/^#|[*!]/.test(line))
    : [];
const files = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard"], {
    cwd: root,
    encoding: "utf8",
})
    .split("\n")
    .filter((file) => /\.(tsx?|jsx?|mjs|cjs)$/.test(file) && existsSync(path.join(root, file)))
    .filter(
        (file) =>
            !generated.some(
                (entry) =>
                    file === entry || file.startsWith(entry.endsWith("/") ? entry : `${entry}/`),
            ),
    );

const DIRECTIVE =
    /^\/\*\s*(glsl|html|css|sql)\s*\*\/$|prettier-ignore|eslint-(disable|enable)|biome-ignore|@ts-(expect-error|ignore|nocheck)|^\/\/\/\s*<|@__PURE__|webpack[A-Z]\w+:|turbopack[A-Z]\w+:/;
const LICENCE = /licen[cs]e|copyright|SPDX-/i;
const LINK = /https?:\/\//;
const LABEL = /^(\/\/|\/\*)\s*[A-Z][A-Za-z0-9'-]*( [A-Za-z0-9'&-]+){0,3}\s*(\*\/)?$/;
const EXPLAINS = /\b(so|because|not|no|never|only|when|if|px|ms)\b/i;

function commentsIn(file) {
    const text = read(file);
    const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
    const found = new Map();
    const collect = (ranges, owner) => {
        for (const range of ranges ?? [])
            found.set(range.pos, { ...range, text: text.slice(range.pos, range.end), owner });
    };
    const visit = (node) => {
        if (node.kind !== ts.SyntaxKind.JsxText) {
            collect(ts.getLeadingCommentRanges(text, node.getFullStart()), node);
            collect(ts.getTrailingCommentRanges(text, node.getEnd()), node);
        }
        node.getChildren(source).forEach(visit);
    };
    visit(source);
    return [...found.values()]
        .sort((a, b) => a.pos - b.pos)
        .map((comment) => ({
            ...comment,
            line: source.getLineAndCharacterOfPosition(comment.pos).line,
            ownLine: /^[ \t{]*$/.test(
                text.slice(text.lastIndexOf("\n", comment.pos) + 1, comment.pos),
            ),
        }));
}

const exported = (node) => {
    for (let at = node; at && !ts.isSourceFile(at); at = at.parent)
        if (
            ts.canHaveModifiers(at) &&
            ts.getModifiers(at)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)
        )
            return true;
    return false;
};

const counted = [];
for (const file of files) {
    const comments = commentsIn(file);
    comments.forEach((comment, i) => {
        const run = comments.filter(
            (other, j) => Math.abs(other.line - comment.line) === Math.abs(j - i),
        );
        const kept =
            DIRECTIVE.test(comment.text) ||
            (values.labels &&
                comment.ownLine &&
                LABEL.test(comment.text) &&
                !EXPLAINS.test(comment.text)) ||
            run.some((other) => LINK.test(other.text)) ||
            (run[0].pos === comments[0].pos &&
                comments[0].line < 2 &&
                run.some((other) => LICENCE.test(other.text))) ||
            (isPackage && comment.text.startsWith("/**") && exported(comment.owner));
        if (!kept)
            counted.push(
                `${file}:${comment.line + 1}  ${comment.text.split("\n")[0].slice(0, 100)}`,
            );
    });
}

if (values.list) console.log(counted.join("\n"));
if (counted.length > max) {
    console.error(
        `${counted.length} comments, limit ${max}. Rename, extract, type or test instead of explaining. ` +
            "A browser, vendor or platform quirk keeps its comment when it links the issue or docs. " +
            (values.labels
                ? "A label is its own line, capitalised, four words at most, naming what's below. "
                : "") +
            "Run with --list to see them.",
    );
    process.exitCode = 1;
} else if (counted.length < max) {
    console.error(
        `${counted.length} comments, limit ${max}. Lower --max to ${counted.length} in package.json.`,
    );
    process.exitCode = 1;
} else console.log(`${counted.length} comments, at the limit`);
