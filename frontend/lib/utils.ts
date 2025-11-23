import { type ClassValue, clsx } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function truncateAddress(address: string, start = 6, end = 4): string {
  if (!address) return "";
  return `${address.slice(0, start)}...${address.slice(-end)}`;
}

export function formatBytes32(bytes32: string): string {
  if (!bytes32 || bytes32.length < 10) return bytes32;
  return `${bytes32.slice(0, 8)}...${bytes32.slice(-6)}`;
}

