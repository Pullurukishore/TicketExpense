'use client';

import AppLayout from './AppLayout';

export default function Navbar({ children }) {
  // If used as wrapper: <Navbar>{children}</Navbar>
  if (children) {
    return <AppLayout>{children}</AppLayout>;
  }
  // If used standalone: <Navbar />
  return <AppLayout>{null}</AppLayout>;
}

export { AppLayout };
