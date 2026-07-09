import type { ReactNode } from "react";

type Props = {
  className?: string;
  children: ReactNode;
};

export default function AlertBanner({ className, children }: Props) {
  return (
    <p className={`text-sm text-red-600 ${className ?? ""}`} role="alert">
      {children}
    </p>
  );
}
