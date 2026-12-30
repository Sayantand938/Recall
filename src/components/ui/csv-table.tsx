import { useMemo } from 'react';
import { ScrollView, View } from 'react-native';

import { AppText } from './app-text';
import { parseCsv } from '@/utils/parse-csv';

export type CsvTableProps = {
  csv: string;
};

const ROW_BORDER = 'border-b border-border';

/** Renders a ```csv fence as an actual table: first row is the header.
 *  Horizontal scroll when there are many columns. */
export function CsvTable({ csv }: CsvTableProps) {
  const rows = useMemo(() => parseCsv(csv), [csv]);
  if (rows.length === 0) return null;

  const columnCount = Math.max(...rows.map((row) => row.length));

  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} className="my-2">
      <View
        style={{ minWidth: columnCount * 120 }}
        className="overflow-hidden rounded-card border border-border bg-surface">
        {rows.map((row, rowIndex) => {
          const isHeader = rowIndex === 0;
          const isLastRow = rowIndex === rows.length - 1;
          return (
            <View
              key={`${rowIndex}-${row.join('|')}`}
              className={`flex-row ${isHeader ? 'bg-surface-elevated' : ''} ${isLastRow ? '' : ROW_BORDER}`}>
              {Array.from({ length: columnCount }, (_cell, columnIndex) => (
                <View
                  key={columnIndex}
                  className={`flex-1 px-3 py-2 ${columnIndex === columnCount - 1 ? '' : 'border-r border-border'}`}>
                  <AppText variant="small" className={isHeader ? 'font-jb-bold text-text-primary' : undefined}>
                    {row[columnIndex] ?? ''}
                  </AppText>
                </View>
              ))}
            </View>
          );
        })}
      </View>
    </ScrollView>
  );
}
