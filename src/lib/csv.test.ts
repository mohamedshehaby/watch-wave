import { describe, expect, it } from "vitest";
import { CsvError, parseCsv, toCsv } from "./csv";

const cells = (text: string) => parseCsv(text).map((r) => r.cells);
const rows = (text: string) => parseCsv(text).map((r) => r.row);

describe("parseCsv bounds", () => {
  it("stops at maxRecords without reading the rest (a later damaged quote is never reached)", () => {
    const parsed = parseCsv(`${"a\n".repeat(50)}"unterminated`, 5);
    expect(parsed).toHaveLength(5);
    expect(parsed[4].row).toBe(5);
    expect(parseCsv("a\nb\nc", 3)).toHaveLength(3);
  });

  it("refuses a record of more than 256 cells and allows exactly 256", () => {
    expect(parseCsv(Array(256).fill("a").join(","))[0].cells).toHaveLength(256);
    expect(() => parseCsv(Array(257).fill("a").join(","))).toThrow(CsvError);
    expect(() => parseCsv(",".repeat(100_000))).toThrow(CsvError);
    expect(() => parseCsv(`h\n${Array(300).fill('"x"').join(",")}`)).toThrow(/row 2/);
  });
});

describe("parseCsv", () => {
  it("splits plain records and numbers them from the header (row 1)", () => {
    expect(parseCsv("Name,Year\nHeat,1995\nUp,2009")).toEqual([
      { row: 1, cells: ["Name", "Year"] },
      { row: 2, cells: ["Heat", "1995"] },
      { row: 3, cells: ["Up", "2009"] },
    ]);
  });

  it("keeps commas, doubled quotes and line breaks inside quoted fields", () => {
    expect(cells('Name,Year\n"Crouching Tiger, Hidden Dragon",2000\n"""Weird"" Al",2022\n"Line\r\nbreak",1')).toEqual([
      ["Name", "Year"],
      ["Crouching Tiger, Hidden Dragon", "2000"],
      ['"Weird" Al', "2022"],
      ["Line\r\nbreak", "1"],
    ]);
  });

  it("ends a record at CRLF, LF or a lone CR", () => {
    expect(cells("a,b\r\nc,d\ne,f\rg,h")).toEqual([["a", "b"], ["c", "d"], ["e", "f"], ["g", "h"]]);
  });

  it("strips one leading BOM only", () => {
    expect(cells("\uFEFFConst,Title\ntt1,X")[0]).toEqual(["Const", "Title"]);
    expect(cells("\uFEFF\uFEFFa")[0]).toEqual(["\uFEFFa"]);
  });

  it("adds no record for a trailing line break and skips blank lines", () => {
    expect(cells("a,b\r\n\r\nc,d\r\n")).toEqual([["a", "b"], ["c", "d"]]);
    expect(cells("a\n\n\n")).toEqual([["a"]]);
    expect(cells("")).toEqual([]);
  });

  it("keeps empty fields, including a trailing one", () => {
    expect(cells("a,,b,\n,")).toEqual([["a", "", "b", ""], ["", ""]]);
  });

  it("takes unquoted fields verbatim (the mappers trim)", () => {
    expect(cells(' a , b"c ')).toEqual([[" a ", ' b"c ']]);
  });

  it("numbers records, not lines, so a quoted line break never shifts later rows", () => {
    expect(rows('h\n"one\ntwo\nthree",x\nnext\nlast')).toEqual([1, 2, 3, 4]);
  });

  it("refuses an unterminated quote with the row it started on", () => {
    expect(() => parseCsv('h\nok\n"never closed,1\nmore')).toThrow(new CsvError(3));
    expect(() => parseCsv('h\nok\n"never closed,1\nmore')).toThrow("This file looks damaged (row 3).");
    // What the import page translates: the code and the row, never the English message.
    expect(new CsvError(3)).toMatchObject({ code: "damaged", row: 3 });
  });

  it("refuses text after a closing quote", () => {
    expect(() => parseCsv('h\n"a"b,1')).toThrow("This file looks damaged (row 2).");
  });

  it("parses a 10,000-row file quickly", () => {
    const text = "Const,Your Rating\n" + Array.from({ length: 10_000 }, (_, i) => `tt${1000000 + i},"8"`).join("\r\n");
    const started = performance.now();
    expect(parseCsv(text)).toHaveLength(10_001);
    expect(performance.now() - started).toBeLessThan(1000);
  });
});

describe("toCsv", () => {
  it("quotes only cells that need it, doubles quotes, ends lines with CRLF and starts with a BOM", () => {
    expect(toCsv([["File", "Title"], ["ratings.csv", 'Say "hi", world'], ["a", "b\nc"]])).toBe(
      '\uFEFFFile,Title\r\nratings.csv,"Say ""hi"", world"\r\na,"b\nc"\r\n',
    );
  });

  it.each([
    ["=HYPERLINK(1)", "'=HYPERLINK(1)"],
    ["+1", "'+1"],
    ["-2", "'-2"],
    ["@SUM(A1)", "'@SUM(A1)"],
    ["\tTab", "'\tTab"],
  ])("defuses a formula-like cell %j", (cell, safe) => {
    expect(toCsv([[cell]])).toBe(`\uFEFF${safe}\r\n`);
  });

  it("quotes a defused cell that starts with CR", () => {
    expect(toCsv([["\rx"]])).toBe('\uFEFF"\'\rx"\r\n');
  });

  it("leaves an = in the middle of a cell alone", () => {
    expect(toCsv([["a=b", "1+1"]])).toBe("\uFEFFa=b,1+1\r\n");
  });

  it("round-trips through parseCsv", () => {
    const table = [["File", "Row", "Title"], ["ratings.csv", "7", 'Quote " and, comma'], ["x", "8", "two\r\nlines"]];
    expect(cells(toCsv(table))).toEqual(table);
  });
});
