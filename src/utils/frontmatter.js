const ISO_DATE_ONLY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const ISO_DATETIME_RE =
	/^(\d{4})-(\d{2})-(\d{2})(?:[Tt ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?(?:[Zz]|([+-]\d{2}):?(\d{2}))?)$/;
const INT_RE = /^[+-]?(?:0|[1-9]\d*)$/;
const FLOAT_RE = /^[+-]?(?:(?:0|[1-9]\d*)\.\d+|\.\d+)(?:[eE][+-]?\d+)?$|^[+-]?(?:0|[1-9]\d*)[eE][+-]?\d+$/;
const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);

function assignSafe(target, key, value) {
	if (FORBIDDEN_KEYS.has(key)) {
		return;
	}
	target[key] = value;
}

function getIndent(line) {
	let i = 0;
	while (i < line.length && line[i] === " ") {
		i += 1;
	}
	return i;
}

function stripInlineComment(raw) {
	let inSingle = false;
	let inDouble = false;
	let escaped = false;
	for (let i = 0; i < raw.length; i += 1) {
		const ch = raw[i];
		if (escaped) {
			escaped = false;
			continue;
		}
		if (inDouble && ch === "\\") {
			escaped = true;
			continue;
		}
		if (!inDouble && ch === "'") {
			inSingle = !inSingle;
			continue;
		}
		if (!inSingle && ch === '"') {
			inDouble = !inDouble;
			continue;
		}
		if (!inSingle && !inDouble && ch === "#") {
			if (i === 0 || /\s/.test(raw[i - 1])) {
				return raw.slice(0, i).trimEnd();
			}
		}
	}
	return raw.trimEnd();
}

function parseDoubleQuoted(raw) {
	let out = "";
	for (let i = 1; i < raw.length - 1; i += 1) {
		const ch = raw[i];
		if (ch !== "\\") {
			out += ch;
			continue;
		}
		i += 1;
		if (i >= raw.length - 1) {
			out += "\\";
			break;
		}
		const next = raw[i];
		switch (next) {
			case "n":
				out += "\n";
				break;
			case "r":
				out += "\r";
				break;
			case "t":
				out += "\t";
				break;
			case "b":
				out += "\b";
				break;
			case "f":
				out += "\f";
				break;
			case "\\":
				out += "\\";
				break;
			case '"':
				out += '"';
				break;
			case "/":
				out += "/";
				break;
			case "u": {
				const hex = raw.slice(i + 1, i + 5);
				if (/^[0-9a-fA-F]{4}$/.test(hex)) {
					out += String.fromCharCode(Number.parseInt(hex, 16));
					i += 4;
				} else {
					out += "\\u";
				}
				break;
			}
			default:
				out += next;
		}
	}
	return out;
}

function parseSingleQuoted(raw) {
	return raw.slice(1, -1).replace(/''/g, "'");
}

function isCompleteQuoted(value, quote) {
	if (value.length < 2 || value[0] !== quote || value[value.length - 1] !== quote) {
		return false;
	}
	if (quote === "'") {
		let i = 1;
		while (i < value.length - 1) {
			if (value[i] === "'") {
				if (value[i + 1] === "'") {
					i += 2;
					continue;
				}
				return false;
			}
			i += 1;
		}
		return true;
	}
	let escaped = false;
	for (let i = 1; i < value.length - 1; i += 1) {
		if (escaped) {
			escaped = false;
			continue;
		}
		if (value[i] === "\\") {
			escaped = true;
			continue;
		}
		if (value[i] === '"') {
			return false;
		}
	}
	return !escaped;
}

function parseIsoDate(value) {
	const dateOnly = ISO_DATE_ONLY_RE.exec(value);
	if (dateOnly) {
		const year = Number(dateOnly[1]);
		const month = Number(dateOnly[2]);
		const day = Number(dateOnly[3]);
		const d = new Date(Date.UTC(year, month - 1, day));
		if (d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day) {
			return d;
		}
		return null;
	}

	const dt = ISO_DATETIME_RE.exec(value);
	if (dt) {
		const normalized = value.includes("T") || value.includes("t") ? value : value.replace(" ", "T");
		const hasZone = /[Zz]$|[+-]\d{2}:?\d{2}$/.test(normalized);
		const d = new Date(hasZone ? normalized : `${normalized}Z`);
		if (!Number.isNaN(d.getTime())) {
			return d;
		}
	}
	return null;
}

function splitFlowItems(inner) {
	const items = [];
	let current = "";
	let depthBracket = 0;
	let depthBrace = 0;
	let inSingle = false;
	let inDouble = false;
	let escaped = false;

	for (let i = 0; i < inner.length; i += 1) {
		const ch = inner[i];
		if (escaped) {
			current += ch;
			escaped = false;
			continue;
		}
		if (inDouble && ch === "\\") {
			current += ch;
			escaped = true;
			continue;
		}
		if (!inDouble && ch === "'") {
			if (inSingle && inner[i + 1] === "'") {
				current += "''";
				i += 1;
				continue;
			}
			inSingle = !inSingle;
			current += ch;
			continue;
		}
		if (!inSingle && ch === '"') {
			inDouble = !inDouble;
			current += ch;
			continue;
		}
		if (!inSingle && !inDouble) {
			if (ch === "[") depthBracket += 1;
			else if (ch === "]") depthBracket -= 1;
			else if (ch === "{") depthBrace += 1;
			else if (ch === "}") depthBrace -= 1;
			else if (ch === "," && depthBracket === 0 && depthBrace === 0) {
				items.push(current.trim());
				current = "";
				continue;
			}
		}
		current += ch;
	}

	if (current.trim() !== "") {
		items.push(current.trim());
	}
	return items;
}

function findUnquotedColon(str) {
	let inSingle = false;
	let inDouble = false;
	let escaped = false;
	let depthBracket = 0;
	let depthBrace = 0;

	for (let i = 0; i < str.length; i += 1) {
		const ch = str[i];
		if (escaped) {
			escaped = false;
			continue;
		}
		if (inDouble && ch === "\\") {
			escaped = true;
			continue;
		}
		if (!inDouble && ch === "'") {
			inSingle = !inSingle;
			continue;
		}
		if (!inSingle && ch === '"') {
			inDouble = !inDouble;
			continue;
		}
		if (!inSingle && !inDouble) {
			if (ch === "[") depthBracket += 1;
			else if (ch === "]") depthBracket = Math.max(0, depthBracket - 1);
			else if (ch === "{") depthBrace += 1;
			else if (ch === "}") depthBrace = Math.max(0, depthBrace - 1);
			else if (ch === ":" && depthBracket === 0 && depthBrace === 0) {
				const next = str[i + 1];
				if (next === undefined || next === " " || next === "\t") {
					return i;
				}
			}
		}
	}
	return -1;
}

function parseKey(rawKey) {
	const trimmed = rawKey.trim();
	if (isCompleteQuoted(trimmed, '"')) {
		return parseDoubleQuoted(trimmed);
	}
	if (isCompleteQuoted(trimmed, "'")) {
		return parseSingleQuoted(trimmed);
	}
	return trimmed;
}

function parseScalar(raw) {
	const value = stripInlineComment(raw).trim();
	if (value === "") {
		return null;
	}

	if (isCompleteQuoted(value, '"')) {
		return parseDoubleQuoted(value);
	}
	if (isCompleteQuoted(value, "'")) {
		return parseSingleQuoted(value);
	}

	if (value.startsWith("[") && value.endsWith("]")) {
		const inner = value.slice(1, -1).trim();
		if (!inner) return [];
		return splitFlowItems(inner).map((item) => parseScalar(item));
	}

	if (value.startsWith("{") && value.endsWith("}")) {
		const inner = value.slice(1, -1).trim();
		const obj = {};
		if (!inner) return obj;
		for (const entry of splitFlowItems(inner)) {
			const colonIdx = findUnquotedColon(entry);
			if (colonIdx === -1) continue;
			const key = parseKey(entry.slice(0, colonIdx));
			const val = parseScalar(entry.slice(colonIdx + 1));
			assignSafe(obj, key, val);
		}
		return obj;
	}

	if (value === "true" || value === "True" || value === "TRUE") return true;
	if (value === "false" || value === "False" || value === "FALSE") return false;
	if (value === "null" || value === "Null" || value === "NULL" || value === "~") return null;

	if (INT_RE.test(value)) {
		const num = Number(value);
		if (Number.isSafeInteger(num)) {
			return num;
		}
	}
	if (FLOAT_RE.test(value)) {
		const num = Number(value);
		if (Number.isFinite(num)) {
			return num;
		}
	}

	const maybeDate = parseIsoDate(value);
	if (maybeDate) {
		return maybeDate;
	}

	return value;
}

function parseBlockScalar(lines, startIdx, parentIndent, indicator) {
	const style = indicator[0]; // '|' or '>'
	const chomp = indicator.includes("-") ? "strip" : indicator.includes("+") ? "keep" : "clip";
	const explicitIndentMatch = indicator.match(/[1-9]/);
	const explicitIndent = explicitIndentMatch ? parentIndent + Number(explicitIndentMatch[0]) : null;

	const rawLines = [];
	let i = startIdx;
	let blockIndent = explicitIndent;

	while (i < lines.length) {
		const line = lines[i];
		if (line.trim() === "") {
			rawLines.push("");
			i += 1;
			continue;
		}
		const indent = getIndent(line);
		if (blockIndent === null) {
			if (indent <= parentIndent) {
				break;
			}
			blockIndent = indent;
		}
		if (indent < blockIndent) {
			break;
		}
		rawLines.push(line.slice(blockIndent));
		i += 1;
	}

	// Trim trailing blank lines for chomp handling.
	let trailingBlanks = 0;
	while (rawLines.length > 0 && rawLines[rawLines.length - 1] === "") {
		rawLines.pop();
		trailingBlanks += 1;
	}

	let text = "";
	if (rawLines.length > 0) {
		if (style === "|") {
			text = rawLines.join("\n");
		} else {
			// Folded block scalar ('>'): fold consecutive non-empty, non-indented lines with spaces.
			const out = [];
			for (let idx = 0; idx < rawLines.length; idx += 1) {
				const cur = rawLines[idx];
				if (idx === 0) {
					out.push(cur);
					continue;
				}
				const prev = rawLines[idx - 1];
				const curIndented = cur.startsWith(" ") || cur.startsWith("\t");
				const prevIndented = prev.startsWith(" ") || prev.startsWith("\t");
				if (cur === "") {
					out.push("\n");
				} else if (prev === "") {
					out.push(cur);
				} else if (curIndented || prevIndented) {
					out.push(`\n${cur}`);
				} else {
					out.push(` ${cur}`);
				}
			}
			text = out.join("");
		}

		if (chomp === "clip") {
			text += "\n";
		} else if (chomp === "keep") {
			text += "\n".repeat(1 + trailingBlanks);
		}
	} else if (chomp === "keep" && trailingBlanks > 0) {
		text = "\n".repeat(trailingBlanks);
	}

	return { value: text, nextIdx: i };
}

function skipEmptyAndComments(lines, idx) {
	let i = idx;
	while (i < lines.length) {
		const trimmed = lines[i].trim();
		if (trimmed === "" || trimmed.startsWith("#")) {
			i += 1;
			continue;
		}
		break;
	}
	return i;
}

function parseBlockSequence(lines, startIdx, seqIndent) {
	const items = [];
	let i = startIdx;

	while (i < lines.length) {
		i = skipEmptyAndComments(lines, i);
		if (i >= lines.length) break;

		const line = lines[i];
		const indent = getIndent(line);
		if (indent < seqIndent) break;
		if (indent > seqIndent) break;

		const trimmed = line.slice(indent);
		if (trimmed !== "-" && !trimmed.startsWith("- ") && !trimmed.startsWith("-\t")) {
			break;
		}

		const afterDash = trimmed.slice(1).trim();
		if (afterDash === "") {
			const nextIdx = skipEmptyAndComments(lines, i + 1);
			if (nextIdx < lines.length && getIndent(lines[nextIdx]) > seqIndent) {
				const childIndent = getIndent(lines[nextIdx]);
				const childTrimmed = lines[nextIdx].slice(childIndent);
				if (childTrimmed === "-" || childTrimmed.startsWith("- ")) {
					const nested = parseBlockSequence(lines, nextIdx, childIndent);
					items.push(nested.value);
					i = nested.nextIdx;
				} else {
					const nested = parseBlockMapping(lines, nextIdx, childIndent);
					items.push(nested.value);
					i = nested.nextIdx;
				}
			} else {
				items.push(null);
				i += 1;
			}
			continue;
		}

		const blockIndicator = /^[|>][+-]?[1-9]?$/.test(stripInlineComment(afterDash).trim())
			? stripInlineComment(afterDash).trim()
			: null;
		if (blockIndicator) {
			const parsed = parseBlockScalar(lines, i + 1, seqIndent, blockIndicator);
			items.push(parsed.value);
			i = parsed.nextIdx;
			continue;
		}

		const colonIdx = findUnquotedColon(afterDash);
		if (colonIdx !== -1 && !afterDash.startsWith("{") && !afterDash.startsWith("[")) {
			// Inline mapping item in a sequence (e.g. `- name: foo`)
			const itemObj = {};
			const key = parseKey(afterDash.slice(0, colonIdx));
			const rest = afterDash.slice(colonIdx + 1).trim();
			const itemIndent = seqIndent + 2;
			if (rest !== "") {
				assignSafe(itemObj, key, parseScalar(rest));
				i += 1;
			} else {
				const nextIdx = skipEmptyAndComments(lines, i + 1);
				if (nextIdx < lines.length && getIndent(lines[nextIdx]) > itemIndent) {
					const childIndent = getIndent(lines[nextIdx]);
					const child = lines[nextIdx].slice(childIndent);
					if (child === "-" || child.startsWith("- ")) {
						const nested = parseBlockSequence(lines, nextIdx, childIndent);
						assignSafe(itemObj, key, nested.value);
						i = nested.nextIdx;
					} else {
						const nested = parseBlockMapping(lines, nextIdx, childIndent);
						assignSafe(itemObj, key, nested.value);
						i = nested.nextIdx;
					}
				} else {
					assignSafe(itemObj, key, null);
					i += 1;
				}
			}

			const extraIdx = skipEmptyAndComments(lines, i);
			if (extraIdx < lines.length && getIndent(lines[extraIdx]) >= itemIndent) {
				const more = parseBlockMapping(lines, extraIdx, getIndent(lines[extraIdx]));
				for (const [k, v] of Object.entries(more.value)) {
					assignSafe(itemObj, k, v);
				}
				i = more.nextIdx;
			}
			items.push(itemObj);
			continue;
		}

		items.push(parseScalar(afterDash));
		i += 1;
	}

	return { value: items, nextIdx: i };
}

function parseBlockMapping(lines, startIdx, baseIndent) {
	const result = {};
	let i = startIdx;

	while (i < lines.length) {
		i = skipEmptyAndComments(lines, i);
		if (i >= lines.length) break;

		const line = lines[i];
		const indent = getIndent(line);
		if (indent < baseIndent) break;
		if (indent > baseIndent) {
			// Unexpected extra indentation outside a parent key; skip defensively.
			i += 1;
			continue;
		}

		const content = line.slice(indent);
		const colonIdx = findUnquotedColon(content);
		if (colonIdx === -1) {
			throw new Error(`Invalid YAML frontmatter line: "${line}"`);
		}

		const key = parseKey(content.slice(0, colonIdx));
		const rawRest = content.slice(colonIdx + 1).trim();
		const cleanedRest = stripInlineComment(rawRest).trim();

		if (cleanedRest === "") {
			const nextIdx = skipEmptyAndComments(lines, i + 1);
			if (nextIdx >= lines.length) {
				assignSafe(result, key, null);
				i = nextIdx;
				continue;
			}

			const nextLine = lines[nextIdx];
			const nextIndent = getIndent(nextLine);
			const nextTrimmed = nextLine.slice(nextIndent);

			// YAML allows block sequences at the same indent as their parent mapping key.
			if (nextIndent >= indent && (nextTrimmed === "-" || nextTrimmed.startsWith("- ") || nextTrimmed.startsWith("-\t"))) {
				const seq = parseBlockSequence(lines, nextIdx, nextIndent);
				assignSafe(result, key, seq.value);
				i = seq.nextIdx;
				continue;
			}

			if (nextIndent > indent) {
				const nested = parseBlockMapping(lines, nextIdx, nextIndent);
				assignSafe(result, key, nested.value);
				i = nested.nextIdx;
				continue;
			}

			assignSafe(result, key, null);
			i += 1;
			continue;
		}

		if (/^[|>][+-]?[1-9]?$/.test(cleanedRest)) {
			const block = parseBlockScalar(lines, i + 1, indent, cleanedRest);
			assignSafe(result, key, block.value);
			i = block.nextIdx;
			continue;
		}

		// Collect multiline flow collection ([...] or {...}) spanning multiple lines.
		if (
			(cleanedRest.startsWith("[") && !cleanedRest.endsWith("]")) ||
			(cleanedRest.startsWith("{") && !cleanedRest.endsWith("}"))
		) {
			const closingChar = cleanedRest.startsWith("[") ? "]" : "}";
			let combined = cleanedRest;
			i += 1;
			while (i < lines.length && !combined.endsWith(closingChar)) {
				const part = stripInlineComment(lines[i]).trim();
				if (part) {
					combined += ` ${part}`;
				}
				i += 1;
			}
			assignSafe(result, key, parseScalar(combined));
			continue;
		}

		// Collect multiline plain scalar continuation lines indented deeper than key.
		let valueStr = rawRest;
		const isQuoted =
			(cleanedRest.startsWith('"') && isCompleteQuoted(cleanedRest, '"')) ||
			(cleanedRest.startsWith("'") && isCompleteQuoted(cleanedRest, "'"));
		const isFlow =
			(cleanedRest.startsWith("[") && cleanedRest.endsWith("]")) ||
			(cleanedRest.startsWith("{") && cleanedRest.endsWith("}"));

		if (!isQuoted && !isFlow) {
			let j = i + 1;
			const extraParts = [];
			while (j < lines.length) {
				const nextLine = lines[j];
				if (nextLine.trim() === "") {
					break;
				}
				const nextIndent = getIndent(nextLine);
				const nextTrimmed = nextLine.slice(nextIndent);
				if (nextIndent <= indent || nextTrimmed.startsWith("#")) {
					break;
				}
				extraParts.push(stripInlineComment(nextTrimmed).trim());
				j += 1;
			}
			if (extraParts.length > 0) {
				valueStr = `${stripInlineComment(valueStr).trim()} ${extraParts.join(" ")}`;
				i = j - 1;
			}
		}

		assignSafe(result, key, parseScalar(valueStr));
		i += 1;
	}

	return { value: result, nextIdx: i };
}

export function parseYaml(yamlText = "") {
	const normalized = String(yamlText).replace(/\r\n?/g, "\n");
	const lines = normalized.split("\n");
	const startIdx = skipEmptyAndComments(lines, 0);
	if (startIdx >= lines.length) {
		return {};
	}
	const baseIndent = getIndent(lines[startIdx]);
	return parseBlockMapping(lines, startIdx, baseIndent).value;
}

/**
 * Parse YAML frontmatter delimited by `---` lines at the top of a Markdown file.
 * Returns `{ data, content }` compatible with gray-matter's common usage.
 */
export function parseFrontmatter(input = "") {
	const raw = String(input);
	const text = raw.startsWith("\uFEFF") ? raw.slice(1) : raw;

	const openMatch = /^---[ \t]*(?:\r?\n|$)/.exec(text);
	if (!openMatch) {
		return { data: {}, content: text };
	}

	const afterOpen = openMatch[0].length;
	const rest = text.slice(afterOpen);

	// Handle immediate empty frontmatter block (`---\n---`).
	const immediateClose = /^(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/.exec(rest);
	if (immediateClose) {
		return {
			data: {},
			content: rest.slice(immediateClose[0].length),
		};
	}

	const closeMatch = /\r?\n(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/.exec(rest);
	if (!closeMatch) {
		return { data: {}, content: text };
	}

	const yamlBlock = rest.slice(0, closeMatch.index);
	const content = rest.slice(closeMatch.index + closeMatch[0].length);
	const data = parseYaml(yamlBlock);

	return { data, content };
}

export default parseFrontmatter;
