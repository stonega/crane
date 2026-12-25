// Lightweight, spec-safe single-pass CSS minifier.
// Preserves strings, data-URI SVGs, url(...), calc(...) operators, var(...),
// custom properties, and descendant combinators (e.g. `.prose :not(pre)`).

const DROP_SPACE_BEFORE = new Set(["{", "}", ";", ",", ")"]);
const DROP_SPACE_AFTER = new Set(["{", "}", ";", ",", "("]);

function isWhitespace(ch) {
	return ch === " " || ch === "\t" || ch === "\n" || ch === "\r" || ch === "\f";
}

function isIdentChar(ch) {
	return ch !== "" && /[a-zA-Z0-9_-]/.test(ch);
}

export function minifyCss(input) {
	if (!input) return "";

	const out = [];
	const len = input.length;
	let i = 0;
	let pendingSpace = false;

	const lastChar = () => (out.length > 0 ? out[out.length - 1] : "");

	const flushSpaceFor = (nextChar) => {
		if (!pendingSpace) return;
		pendingSpace = false;

		if (DROP_SPACE_BEFORE.has(nextChar)) return;

		const prev = lastChar();
		if (!prev || DROP_SPACE_AFTER.has(prev)) return;
		if (prev === ":" && nextChar !== ";" && nextChar !== "}") return;

		out.push(" ");
	};

	while (i < len) {
		const ch = input[i];

		// 1. Strip comments, treating them as token-separating whitespace
		if (ch === "/" && input[i + 1] === "*") {
			i += 2;
			while (i < len && !(input[i] === "*" && input[i + 1] === "/")) {
				i++;
			}
			i = Math.min(len, i + 2);
			pendingSpace = true;
			continue;
		}

		// 2. Collapse whitespace runs
		if (isWhitespace(ch)) {
			while (i < len && isWhitespace(input[i])) i++;
			pendingSpace = true;
			continue;
		}

		// 3. Preserve quoted strings verbatim (including data-URI SVGs)
		if (ch === '"' || ch === "'") {
			flushSpaceFor(ch);
			const quote = ch;
			out.push(quote);
			i++;
			while (i < len) {
				const c = input[i];
				out.push(c);
				i++;
				if (c === "\\" && i < len) {
					out.push(input[i]);
					i++;
				} else if (c === quote) {
					break;
				}
			}
			continue;
		}

		// 4. Preserve url(...) contents verbatim (quoted or unquoted)
		if (
			(ch === "u" || ch === "U") &&
			input.slice(i, i + 4).toLowerCase() === "url(" &&
			!isIdentChar(lastChar())
		) {
			flushSpaceFor("u");
			out.push("u", "r", "l", "(");
			i += 4;
			while (i < len && isWhitespace(input[i])) i++;

			if (i < len && (input[i] === '"' || input[i] === "'")) {
				const quote = input[i];
				out.push(quote);
				i++;
				while (i < len) {
					const c = input[i];
					out.push(c);
					i++;
					if (c === "\\" && i < len) {
						out.push(input[i]);
						i++;
					} else if (c === quote) {
						break;
					}
				}
				while (i < len && isWhitespace(input[i])) i++;
				if (i < len && input[i] === ")") {
					out.push(")");
					i++;
				}
			} else {
				const rawUrl = [];
				while (i < len) {
					const c = input[i];
					if (c === "\\" && i + 1 < len) {
						rawUrl.push(c, input[i + 1]);
						i += 2;
						continue;
					}
					if (c === ")") {
						i++;
						break;
					}
					rawUrl.push(c);
					i++;
				}
				const trimmed = rawUrl.join("").trimEnd();
				for (const c of trimmed) out.push(c);
				out.push(")");
			}
			continue;
		}

		// 5. Drop redundant trailing semicolon before closing brace
		if (ch === "}") {
			pendingSpace = false;
			if (lastChar() === ";") {
				out.pop();
			}
			out.push("}");
			i++;
			continue;
		}

		flushSpaceFor(ch);
		out.push(ch);
		i++;
	}

	return out.join("");
}
