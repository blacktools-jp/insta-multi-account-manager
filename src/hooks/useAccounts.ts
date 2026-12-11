'use client';
import { useFetch } from './useFetch';
import { BASE_PATH } from '@/lib/constants';

interface Account {
  id: string;
  instagram_id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  followers_count: number;
  posts_count: number;
  status: string;
  category: string;
  token_group_id: string | null;
}

export function useAccounts() {
  const { data, error, isLoading, refetch } = useFetch<Account[]>(`${BASE_PATH}/api/accounts`);
  return { accounts: data || [], error, isLoading, refetch };
}
