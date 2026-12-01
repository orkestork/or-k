"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Button } from "@/components/work/ui/button";

const PayrollVisibility = createContext({
  visible: false,
  toggle: () => {},
});

export function PayrollVisibilityProvider({ children, className }: { children: ReactNode; className: string }) {
  const [visible, setVisible] = useState(false);
  return (
    <PayrollVisibility.Provider value={{ visible, toggle: () => setVisible((current) => !current) }}>
      <div className={className}>{children}</div>
    </PayrollVisibility.Provider>
  );
}

export function PayrollVisibilityToggle() {
  const { visible, toggle } = useContext(PayrollVisibility);
  const label = visible ? "Ocultar costos de nómina" : "Mostrar costos de nómina";
  const Icon = visible ? EyeOff : Eye;

  return (
    <Button type="button" variant="ghost" size="icon-sm" onClick={toggle} aria-label={label} title={label}>
      <Icon className="size-4" aria-hidden="true" />
    </Button>
  );
}

export function PayrollValue({ value }: { value: string }) {
  const { visible } = useContext(PayrollVisibility);
  return visible ? <>{value}</> : <span aria-label="Importe oculto">••••••</span>;
}
