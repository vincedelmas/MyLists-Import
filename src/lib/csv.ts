export interface ParsedCsv {
    headers: string[];
    rows: { rowNumber: number; values: Record<string, string> }[];
}


export const parseCsvRows = (input: string): string[][] => {
    const text = input.replace(/^\uFEFF/, "");
    const rows: string[][] = [];
    let row: string[] = [];
    let field = "";
    let inQuotes = false;

    for (let i = 0; i < text.length; i++) {
        const ch = text[i];

        if (inQuotes) {
            if (ch === '"') {
                if (text[i + 1] === '"') {
                    field += '"';
                    i++;
                }
                else {
                    inQuotes = false;
                }
            }
            else {
                field += ch;
            }
            continue;
        }

        if (ch === '"' && field.length === 0) {
            inQuotes = true;
        }
        else if (ch === ",") {
            row.push(field);
            field = "";
        }
        else if (ch === "\r" || ch === "\n") {
            if (ch === "\r" && text[i + 1] === "\n") i++;
            row.push(field);
            if (row.some(cell => cell.trim() !== "")) {
                rows.push(row);
            }
            row = [];
            field = "";
        }
        else {
            field += ch;
        }
    }

    if (inQuotes) {
        throw new Error("Malformed CSV: unclosed quoted field.");
    }

    if (field.length > 0 || row.length > 0) {
        row.push(field);
        if (row.some(cell => cell.trim() !== "")) {
            rows.push(row);
        }
    }

    return rows;
};


export const parseCsvRecords = (input: string): ParsedCsv => {
    const rawRows = parseCsvRows(input);
    if (rawRows.length === 0) {
        return { headers: [], rows: [] };
    }

    const headers = rawRows[0].map(h => h.trim());
    if (headers.some(h => !h)) {
        throw new Error("Malformed CSV: header row contains an empty column name.");
    }
    if (new Set(headers).size !== headers.length) {
        throw new Error("Malformed CSV: header row contains duplicate column names.");
    }

    const rows = rawRows.slice(1).map((cells, idx) => {
        if (cells.length !== headers.length) {
            throw new Error(`Malformed CSV at row ${idx + 2}: expected ${headers.length} columns, found ${cells.length}.`);
        }
        const values: Record<string, string> = {};
        for (let col = 0; col < headers.length; col++) {
            values[headers[col]] = cells[col];
        }
        return { rowNumber: idx + 2, values };
    });

    return { headers, rows };
};
