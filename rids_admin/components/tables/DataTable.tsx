import React from 'react';

export interface Column<T> {
  key: string;
  header: string;
  render: (row: T) => React.ReactNode;
}

export function DataTable<T>({
  rows,
  columns,
  emptyText = 'No records found',
  onRowClick,
}: {
  rows: T[];
  columns: Column<T>[];
  emptyText?: string;
  onRowClick?: (row: T) => void;
}) {
  return (
    <div className="rids-card overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-rids-glassBorder bg-rids-secondary/80">
              {columns.map((c) => (
                <th
                  key={c.key}
                  className="px-4 py-3.5 text-[11px] font-bold uppercase tracking-wider text-rids-blue/80"
                >
                  {c.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-rids-glassBorder">
            {rows.length === 0 ? (
              <tr>
                <td
                  colSpan={columns.length}
                  className="px-4 py-10 text-center text-sm text-rids-softWhite/50"
                >
                  {emptyText}
                </td>
              </tr>
            ) : (
              rows.map((row, idx) => (
                <tr
                  key={idx}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  className={
                    onRowClick
                      ? 'hover:bg-rids-blue/[0.07] cursor-pointer transition-colors'
                      : 'hover:bg-white/[0.04] transition-colors'
                  }
                >
                  {columns.map((c) => (
                    <td
                      key={c.key}
                      className="px-4 py-3 text-sm text-rids-softWhite/90"
                    >
                      {c.render(row)}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
