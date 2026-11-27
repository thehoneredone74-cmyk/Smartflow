import * as DropdownPrimitive from "@radix-ui/react-dropdown-menu";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

export const Dropdown = DropdownPrimitive.Root;
export const DropdownTrigger = DropdownPrimitive.Trigger;

export function DropdownContent({
  children,
  className,
  align = "end",
  sideOffset = 8,
}: {
  children: React.ReactNode;
  className?: string;
  align?: "start" | "center" | "end";
  sideOffset?: number;
}) {
  return (
    <DropdownPrimitive.Portal>
      <DropdownPrimitive.Content
        align={align}
        sideOffset={sideOffset}
        className={cn(
          "z-50 min-w-52 rounded-xl border border-line bg-white p-1.5 shadow-float outline-none data-[state=open]:animate-fade-up",
          className,
        )}
      >
        {children}
      </DropdownPrimitive.Content>
    </DropdownPrimitive.Portal>
  );
}

export function DropdownLabel({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <DropdownPrimitive.Label
      className={cn("px-2.5 py-1.5 text-[11.5px] font-semibold uppercase tracking-[0.08em] text-slate-400", className)}
    >
      {children}
    </DropdownPrimitive.Label>
  );
}

export function DropdownItem({
  children,
  onSelect,
  icon,
  destructive = false,
  selected = false,
  disabled = false,
}: {
  children: React.ReactNode;
  onSelect?: () => void;
  icon?: React.ReactNode;
  destructive?: boolean;
  selected?: boolean;
  disabled?: boolean;
}) {
  return (
    <DropdownPrimitive.Item
      disabled={disabled}
      onSelect={onSelect}
      className={cn(
        "flex cursor-pointer select-none items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium outline-none transition-colors data-[highlighted]:bg-slate-50 data-[disabled]:cursor-not-allowed data-[disabled]:opacity-50",
        destructive ? "text-rose-600 data-[highlighted]:bg-rose-50" : "text-slate-700",
      )}
    >
      {icon ? <span className="text-slate-400">{icon}</span> : null}
      <span className="flex-1">{children}</span>
      {selected ? <Check className="h-3.5 w-3.5 text-brand-600" /> : null}
    </DropdownPrimitive.Item>
  );
}

export function DropdownSeparator() {
  return <DropdownPrimitive.Separator className="my-1.5 h-px bg-line" />;
}
