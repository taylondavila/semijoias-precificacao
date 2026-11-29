import { useQuery } from '@tanstack/react-query';
import { api } from './api';
import type { Category, Expense, Material, Settings, Supplier, Unit } from './types';

export const useCategories = () => useQuery({ queryKey: ['categories'], queryFn: () => api.get<Category[]>('/categories') });
export const useUnits = () => useQuery({ queryKey: ['units'], queryFn: () => api.get<Unit[]>('/units') });
export const useSuppliers = () => useQuery({ queryKey: ['suppliers'], queryFn: () => api.get<Supplier[]>('/suppliers') });
export const useExpenses = () => useQuery({ queryKey: ['expenses'], queryFn: () => api.get<Expense[]>('/expenses') });
export const useSettings = () => useQuery({ queryKey: ['settings'], queryFn: () => api.get<Settings>('/settings') });
export const useMaterials = () => useQuery({ queryKey: ['materials'], queryFn: () => api.get<Material[]>('/materials') });
