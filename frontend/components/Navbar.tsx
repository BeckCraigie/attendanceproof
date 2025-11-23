"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, X, GraduationCap } from "lucide-react";
import { ConnectWallet } from "./ConnectWallet";
import { cn } from "@/lib/utils";

export function Navbar() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const pathname = usePathname();

  const navItems = [
    { href: "/", label: "Courses" },
    { href: "/my-attendance", label: "My Attendance" },
    { href: "/instructor", label: "Instructor" },
  ];

  return (
    <nav className="sticky top-0 z-50 w-full border-b border-white/10 bg-gray-900/80 backdrop-blur-xl">
      <div className="container mx-auto px-4">
        <div className="flex h-16 items-center justify-between">
          {/* Logo */}
          <Link href="/" className="flex items-center gap-2 hover:opacity-80 transition">
            <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-blue-500 to-purple-600 flex items-center justify-center">
              <GraduationCap className="h-6 w-6 text-white" />
            </div>
            <span className="text-xl font-bold bg-gradient-to-r from-blue-400 to-purple-400 bg-clip-text text-transparent">
              Attendance Proof
            </span>
          </Link>

          {/* Desktop Nav */}
          <div className="hidden md:flex items-center gap-6">
            {navItems.map((item) => (
              <Link
                key={item.href}
                href={item.href as any}
                className={cn(
                  "text-sm font-medium transition hover:text-blue-400",
                  pathname === item.href
                    ? "text-blue-400"
                    : "text-gray-300"
                )}
              >
                {item.label}
              </Link>
            ))}
            <ConnectWallet onConnected={() => {}} />
          </div>

          {/* Mobile Menu Button */}
          <button
            className="md:hidden p-2 text-gray-300 hover:text-white transition"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
          >
            {mobileMenuOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
          </button>
        </div>

        {/* Mobile Menu */}
        {mobileMenuOpen && (
          <div className="md:hidden py-4 space-y-3 border-t border-white/10">
            {navItems.map((item) => (
              <Link
                key={item.href}
                href={item.href as any}
                onClick={() => setMobileMenuOpen(false)}
                className={cn(
                  "block px-4 py-2 rounded-lg text-sm font-medium transition",
                  pathname === item.href
                    ? "bg-blue-500/20 text-blue-400"
                    : "text-gray-300 hover:bg-white/5"
                )}
              >
                {item.label}
              </Link>
            ))}
            <div className="px-4">
              <ConnectWallet onConnected={() => {}} />
            </div>
          </div>
        )}
      </div>
    </nav>
  );
}

