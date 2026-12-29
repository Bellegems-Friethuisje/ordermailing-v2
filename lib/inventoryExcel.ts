import * as XLSX from "xlsx";
import type { InventoryItem } from "./useLiveInventory";

// Laid out like the price workbook kept by hand: one tab per supplier, the
// supplier's name on top, then "code | product | …" with a dated price column.

const EURO = '#,##0.00 "€"';
const MONTHS = ["jan", "feb", "maa", "apr", "mei", "jun", "jul", "aug", "sep", "okt", "nov", "dec"];

/** Supplier article numbers lead the supplier's product name: "A00354 - …". */
function articleCode(item: InventoryItem): string {
  if (item.source === "standalone") return "";
  return /^\s*([A-Z]?\d{4,})\b/.exec(item.supplierProductName ?? "")?.[1] ?? "";
}

/** Excel allows 31 characters, none of []:*?/\ and no two tabs alike. */
function tabName(name: string, taken: Set<string>): string {
  const clean = name.replace(/[[\]:*?/\\]/g, " ").trim().slice(0, 31) || "Onbekend";
  let tab = clean;
  for (let n = 2; taken.has(tab.toLowerCase()); n++) tab = `${clean.slice(0, 28)} ${n}`;
  taken.add(tab.toLowerCase());
  return tab;
}

function money(sheet: XLSX.WorkSheet, address: string, value: number, formula?: string) {
  sheet[address] = { t: "n", v: value, z: EURO, ...(formula && { f: formula }) };
}

export function buildInventoryWorkbook(items: InventoryItem[], countedOn: Date): XLSX.WorkBook {
  const priceHeader = `€ ${MONTHS[countedOn.getMonth()]} '${String(countedOn.getFullYear()).slice(2)}`;

  const groups = new Map<string, InventoryItem[]>();
  for (const item of items) {
    const name = item.supplierCompanyName || "Onbekend";
    groups.set(name, [...(groups.get(name) ?? []), item]);
  }
  // Same order as on screen: suppliers by name, non-orderable products last.
  const ordered = [...groups].sort(
    ([a, x], [b, y]) =>
      Number(x[0].source === "standalone") - Number(y[0].source === "standalone") || a.localeCompare(b),
  );

  const taken = new Set(["overzicht"]);
  const tabs = ordered.map(([supplier, rows]) => {
    const sheet = XLSX.utils.aoa_to_sheet([
      ["", supplier.toUpperCase()],
      ["code", "product", "aantal", "eenheid", priceHeader, "totaal"],
    ]);
    let total = 0;
    rows.forEach((item, i) => {
      const row = i + 3;
      const quantity = Number(item.quantity) || 0;
      const price = item.priceAtCount || 0;
      total += quantity * price;
      XLSX.utils.sheet_add_aoa(sheet, [[articleCode(item), item.internalName, quantity, item.priceUnit ?? "stuk"]], {
        origin: `A${row}`,
      });
      // A missing price stays empty rather than reading as "free".
      if (price > 0) money(sheet, `E${row}`, price);
      money(sheet, `F${row}`, quantity * price, `C${row}*E${row}`);
    });
    const last = rows.length + 2;
    XLSX.utils.sheet_add_aoa(sheet, [["", "Totaal"]], { origin: `A${last + 1}` });
    money(sheet, `F${last + 1}`, total, `SUM(F3:F${last})`);
    sheet["!ref"] = `A1:F${last + 1}`;
    sheet["!cols"] = [14, 60, 9, 10, 12, 14].map((wch) => ({ wch }));
    return { supplier, name: tabName(supplier, taken), sheet, total, totalCell: `F${last + 1}` };
  });

  const overview = XLSX.utils.aoa_to_sheet([
    ["", "OVERZICHT"],
    ["", "leverancier", "totaal"],
  ]);
  tabs.forEach((tab, i) => {
    XLSX.utils.sheet_add_aoa(overview, [["", tab.supplier]], { origin: `A${i + 3}` });
    money(overview, `C${i + 3}`, tab.total, `'${tab.name.replace(/'/g, "''")}'!${tab.totalCell}`);
  });
  const end = tabs.length + 2;
  XLSX.utils.sheet_add_aoa(overview, [["", "Totaal"]], { origin: `A${end + 1}` });
  money(
    overview,
    `C${end + 1}`,
    tabs.reduce((sum, tab) => sum + tab.total, 0),
    `SUM(C3:C${end})`,
  );
  overview["!ref"] = `A1:C${end + 1}`;
  overview["!cols"] = [3, 40, 16].map((wch) => ({ wch }));

  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, overview, "Overzicht");
  for (const tab of tabs) XLSX.utils.book_append_sheet(book, tab.sheet, tab.name);
  return book;
}

export function downloadInventoryExcel(items: InventoryItem[], label: string, countedOn: Date) {
  const file = label.replace(/[<>:"/\\|?*]/g, " ").trim() || "Inventaris";
  XLSX.writeFile(buildInventoryWorkbook(items, countedOn), `${file}.xlsx`);
}
