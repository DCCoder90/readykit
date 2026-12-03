/** Splits a point's checklist text into checkable steps and plain notes (no HTML rendering). */
export type ChecklistLine = { kind: 'step'; text: string } | { kind: 'text'; text: string };

export function parseChecklist(src: string | null | undefined): ChecklistLine[] {
	if (!src) return [];
	const out: ChecklistLine[] = [];
	for (const raw of src.split(/\r?\n/)) {
		const line = raw.trim();
		if (!line) continue;
		const step = /^(?:[-*+]|\d+[.)])\s+(?:\[[ xX]?\]\s*)?(.*)$/.exec(line);
		if (step) out.push({ kind: 'step', text: step[1] });
		else out.push({ kind: 'text', text: line });
	}
	return out;
}
