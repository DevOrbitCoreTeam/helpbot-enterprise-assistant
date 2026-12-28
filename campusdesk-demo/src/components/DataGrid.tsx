import React, { useMemo, useState } from "react";
import {
  ColumnDef,
  ColumnFiltersState,
  SortingState,
  VisibilityState,
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
} from "@tanstack/react-table";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Columns3,
  Download,
  Search,
} from "lucide-react";
import { Skeleton } from "./Skeletons";

export interface DataGridProps<T extends object> {
  data: T[];
  columns: ColumnDef<T, unknown>[];
  loading?: boolean;
  error?: string | null;
  emptyMessage?: string;
  searchPlaceholder?: string;
  exportFilename?: string;
  enableRowSelection?: boolean;
  enableColumnFilters?: boolean;
  initialPageSize?: number;
  toolbarExtra?: React.ReactNode;
  onRowSelectionChange?: (selectedRows: T[]) => void;
}

function escapeCsvCell(value: unknown): string {
  const text = value === null || value === undefined ? "" : String(value);
  if (/[",\n\r]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

export function DataGrid<T extends object>({
  data,
  columns,
  loading = false,
  error = null,
  emptyMessage = "No records found.",
  searchPlaceholder = "Search records...",
  exportFilename = "campusdesk-export.csv",
  enableRowSelection = false,
  enableColumnFilters = true,
  initialPageSize = 10,
  toolbarExtra,
  onRowSelectionChange,
}: DataGridProps<T>) {
  const [sorting, setSorting] = useState<SortingState>([]);
  const [globalFilter, setGlobalFilter] = useState("");
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([]);
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>({});
  const [rowSelection, setRowSelection] = useState<Record<string, boolean>>({});
  const [showColumnMenu, setShowColumnMenu] = useState(false);

  const effectiveColumns = useMemo<ColumnDef<T, unknown>[]>(() => {
    if (!enableRowSelection) return columns;
    const selectCol: ColumnDef<T, unknown> = {
      id: "__select__",
      header: ({ table }) => (
        <input
          type="checkbox"
          aria-label="Select all rows"
          checked={table.getIsAllPageRowsSelected()}
          onChange={table.getToggleAllPageRowsSelectedHandler()}
        />
      ),
      cell: ({ row }) => (
        <input
          type="checkbox"
          aria-label={`Select row ${row.index + 1}`}
          checked={row.getIsSelected()}
          onChange={row.getToggleSelectedHandler()}
        />
      ),
      enableSorting: false,
      enableColumnFilter: false,
      enableHiding: false,
    };
    return [selectCol, ...columns];
  }, [columns, enableRowSelection]);

  const table = useReactTable({
    data,
    columns: effectiveColumns,
    state: {
      sorting,
      globalFilter,
      columnFilters,
      columnVisibility,
      rowSelection,
    },
    initialState: {
      pagination: { pageSize: initialPageSize },
    },
    onSortingChange: setSorting,
    onGlobalFilterChange: setGlobalFilter,
    onColumnFiltersChange: setColumnFilters,
    onColumnVisibilityChange: setColumnVisibility,
    onRowSelectionChange: (updater) => {
      const next = typeof updater === "function" ? updater(rowSelection) : updater;
      setRowSelection(next);
      if (onRowSelectionChange) {
        const selected = table
          .getRowModel()
          .rows.filter((r) => next[r.id])
          .map((r) => r.original);
        onRowSelectionChange(selected);
      }
    },
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
  });

  const handleExportCsv = () => {
    const visibleCols = table
      .getVisibleLeafColumns()
      .filter((col) => col.id !== "__select__" && col.id !== "actions");
    const headers = visibleCols.map((col) =>
      typeof col.columnDef.header === "string" ? col.columnDef.header : col.id
    );
    const rows = table.getFilteredRowModel().rows.map((row) =>
      visibleCols.map((col) => escapeCsvCell(row.getValue(col.id))).join(",")
    );
    const csvContent = [headers.map(escapeCsvCell).join(","), ...rows].join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = exportFilename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const rows = table.getRowModel().rows;
  const totalFiltered = table.getFilteredRowModel().rows.length;

  return (
    <div className="cd-grid-shell" data-testid="campusdesk-datagrid">
      <div className="cd-grid-toolbar">
        <div className="cd-grid-toolbar-left">
          <div className="cd-grid-search">
            <Search size={15} className="cd-grid-search-icon" aria-hidden="true" />
            <input
              type="search"
              value={globalFilter}
              onChange={(e) => setGlobalFilter(e.target.value)}
              placeholder={searchPlaceholder}
              aria-label={searchPlaceholder}
            />
          </div>
          {toolbarExtra}
        </div>
        <div className="cd-grid-toolbar-right">
          <div className="cd-grid-col-menu-wrap">
            <button
              type="button"
              className="cd-btn cd-btn-secondary cd-btn-sm"
              onClick={() => setShowColumnMenu((v) => !v)}
              aria-expanded={showColumnMenu}
            >
              <Columns3 size={14} aria-hidden="true" />
              Columns
            </button>
            {showColumnMenu && (
              <div className="cd-grid-col-menu" role="menu">
                {table
                  .getAllLeafColumns()
                  .filter((col) => col.getCanHide())
                  .map((col) => (
                    <label key={col.id}>
                      <input
                        type="checkbox"
                        checked={col.getIsVisible()}
                        onChange={col.getToggleVisibilityHandler()}
                      />
                      <span>
                        {typeof col.columnDef.header === "string"
                          ? col.columnDef.header
                          : col.id}
                      </span>
                    </label>
                  ))}
              </div>
            )}
          </div>
          <button
            type="button"
            className="cd-btn cd-btn-secondary cd-btn-sm"
            onClick={handleExportCsv}
            disabled={totalFiltered === 0}
          >
            <Download size={14} aria-hidden="true" />
            Export CSV
          </button>
        </div>
      </div>

      {error ? (
        <div className="cd-grid-error" role="alert">
          {error}
        </div>
      ) : loading ? (
        <div role="status" aria-live="polite" aria-busy="true" aria-label="Loading table data">
          <div className="cd-grid-table-wrap cd-grid-skeleton-table-wrap">
            <table className="cd-grid-table">
              <thead>
                {table.getHeaderGroups().map((headerGroup) => (
                  <tr key={headerGroup.id}>
                    {headerGroup.headers.map((header) => (
                      <th key={header.id} scope="col">
                        {header.isPlaceholder
                          ? null
                          : flexRender(header.column.columnDef.header, header.getContext())}
                      </th>
                    ))}
                  </tr>
                ))}
              </thead>
              <tbody>
                {[0, 1, 2, 3, 4].map((rowIdx) => (
                  <tr key={rowIdx}>
                    {table.getVisibleLeafColumns().map((col, colIdx) => (
                      <td key={col.id}>
                        <Skeleton
                          width={`${78 - ((rowIdx + colIdx) % 3) * 14}%`}
                          height={14}
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="cd-grid-skeleton-mobile" aria-hidden="true">
            {[0, 1, 2].map((cardIdx) => (
              <div key={cardIdx} className="cd-grid-mobile-card">
                {table.getVisibleLeafColumns().slice(0, 4).map((col, colIdx) => (
                  <div key={col.id} className="cd-grid-mobile-row">
                    <Skeleton width={84} height={12} />
                    <Skeleton width={`${54 + ((cardIdx + colIdx) % 3) * 12}%`} height={13} />
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      ) : rows.length === 0 ? (
        <div className="cd-grid-empty">{emptyMessage}</div>
      ) : (
        <>
          <div className="cd-grid-table-wrap">
            <table className="cd-grid-table">
              <thead>
                {table.getHeaderGroups().map((headerGroup) => (
                  <tr key={headerGroup.id}>
                    {headerGroup.headers.map((header) => {
                      const canSort = header.column.getCanSort();
                      const sorted = header.column.getIsSorted();
                      const canFilter =
                        enableColumnFilters &&
                        header.column.getCanFilter() &&
                        header.column.id !== "actions" &&
                        header.column.id !== "__select__";

                      return (
                        <th key={header.id} scope="col">
                          {header.isPlaceholder ? null : canSort ? (
                            <button
                              type="button"
                              className="cd-grid-sort-btn"
                              onClick={header.column.getToggleSortingHandler()}
                            >
                              {flexRender(
                                header.column.columnDef.header,
                                header.getContext()
                              )}
                              {sorted === "asc" ? (
                                <ArrowUp size={13} aria-hidden="true" />
                              ) : sorted === "desc" ? (
                                <ArrowDown size={13} aria-hidden="true" />
                              ) : (
                                <ArrowUpDown size={13} opacity={0.45} aria-hidden="true" />
                              )}
                            </button>
                          ) : (
                            flexRender(
                              header.column.columnDef.header,
                              header.getContext()
                            )
                          )}
                          {canFilter && (
                            <input
                              type="text"
                              className="cd-grid-col-filter"
                              value={(header.column.getFilterValue() as string) ?? ""}
                              onChange={(e) =>
                                header.column.setFilterValue(e.target.value || undefined)
                              }
                              placeholder="Filter..."
                              aria-label={`Filter ${
                                typeof header.column.columnDef.header === "string"
                                  ? header.column.columnDef.header
                                  : header.column.id
                              }`}
                            />
                          )}
                        </th>
                      );
                    })}
                  </tr>
                ))}
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr
                    key={row.id}
                    className={row.getIsSelected() ? "is-selected" : undefined}
                  >
                    {row.getVisibleCells().map((cell) => (
                      <td key={cell.id}>
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="cd-grid-mobile-cards">
            {rows.map((row) => (
              <div key={row.id} className="cd-grid-mobile-card">
                {row.getVisibleCells().map((cell) => {
                  const label =
                    typeof cell.column.columnDef.header === "string"
                      ? cell.column.columnDef.header
                      : cell.column.id;
                  return (
                    <div key={cell.id} className="cd-grid-mobile-row">
                      <span className="cd-grid-mobile-label">{label}</span>
                      <span>
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </span>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </>
      )}

      <div className="cd-grid-footer">
        <span>
          Showing {rows.length} of {totalFiltered} matching record(s)
        </span>
        <div className="cd-grid-pager">
          <label htmlFor="cd-page-size" className="sr-only">
            Rows per page
          </label>
          <select
            id="cd-page-size"
            value={table.getState().pagination.pageSize}
            onChange={(e) => table.setPageSize(Number(e.target.value))}
          >
            {[5, 10, 20, 50].map((size) => (
              <option key={size} value={size}>
                {size} / page
              </option>
            ))}
          </select>
          <button
            type="button"
            className="cd-btn cd-btn-secondary cd-btn-sm"
            onClick={() => table.previousPage()}
            disabled={!table.getCanPreviousPage()}
          >
            Prev
          </button>
          <span>
            Page {table.getState().pagination.pageIndex + 1} of{" "}
            {Math.max(1, table.getPageCount())}
          </span>
          <button
            type="button"
            className="cd-btn cd-btn-secondary cd-btn-sm"
            onClick={() => table.nextPage()}
            disabled={!table.getCanNextPage()}
          >
            Next
          </button>
        </div>
      </div>
    </div>
  );
}
