import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DataTable, type ColumnDef } from '../src/components/tables/DataTable';

interface Item {
  id: string;
  sku: string;
  name: string;
}

const rows: Item[] = [
  { id: '1', sku: 'MAT-001', name: 'Electric Motor' },
  { id: '2', sku: 'MAT-002', name: 'Steel Shaft' },
  { id: '3', sku: 'MAT-003', name: 'Ball Bearing' },
];

const columns: ColumnDef<Item>[] = [
  { key: 'sku', header: 'SKU', sortable: true, sortValue: (r) => r.sku, render: (r) => r.sku },
  { key: 'name', header: 'Name', render: (r) => r.name },
];

describe('DataTable component', () => {
  it('filters records by search query and paginates', () => {
    render(
      <DataTable
        data={rows}
        columns={columns}
        pageSize={2}
        getRowKey={(r) => r.id}
        searchFilter={(r, q) => r.sku.toLowerCase().includes(q) || r.name.toLowerCase().includes(q)}
      />,
    );

    expect(screen.getByText('MAT-001')).toBeInTheDocument();
    expect(screen.getByText('MAT-002')).toBeInTheDocument();
    expect(screen.queryByText('MAT-003')).not.toBeInTheDocument();

    fireEvent.click(screen.getByLabelText('Next page'));
    expect(screen.getByText('MAT-003')).toBeInTheDocument();

    const searchInput = screen.getByPlaceholderText('Search records...');
    fireEvent.change(searchInput, { target: { value: 'Motor' } });
    expect(screen.getByText('MAT-001')).toBeInTheDocument();
    expect(screen.queryByText('MAT-003')).not.toBeInTheDocument();
  });

  it('renders loading skeleton when isLoading is true', () => {
    const { container } = render(
      <DataTable data={[]} columns={columns} isLoading getRowKey={(r) => r.id} />,
    );
    expect(container.querySelectorAll('.animate-pulse').length).toBeGreaterThan(0);
  });
});
