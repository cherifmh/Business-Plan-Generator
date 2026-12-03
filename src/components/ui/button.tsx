import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "bpg-button inline-flex min-w-0 max-w-full items-center justify-center gap-2 whitespace-normal rounded-md text-center text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--bpg-action-focus)] disabled:cursor-not-allowed disabled:border disabled:border-[var(--bpg-action-border)] disabled:bg-[var(--bpg-action-tint)] disabled:text-[var(--bpg-action-ink)] disabled:shadow-none motion-reduce:transition-none [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "bg-[var(--bpg-action)] font-semibold text-[var(--bpg-action-text)] shadow-sm enabled:hover:bg-[var(--bpg-action-hover)] enabled:active:shadow-inner",
        destructive: "bg-[var(--bpg-action-danger)] text-[var(--bpg-action-danger-text)] enabled:hover:brightness-90 enabled:active:shadow-inner",
        outline: "border border-[var(--bpg-action-border)] bg-[var(--bpg-action-surface)] text-[var(--bpg-action-ink)] hover:bg-[var(--bpg-action-tint)] enabled:active:shadow-inner",
        secondary: "bg-[var(--bpg-action-tint)] font-semibold text-[var(--bpg-action-ink)] hover:bg-[var(--bpg-action-surface)] enabled:active:shadow-inner",
        ghost: "text-[var(--bpg-action-ink)] hover:bg-[var(--bpg-action-tint)] enabled:active:shadow-inner",
        dangerGhost: "text-[var(--bpg-action-danger)] hover:bg-[var(--bpg-action-tint)] enabled:active:shadow-inner",
        link: "text-[var(--bpg-action)] underline-offset-4 hover:underline",
        gold: "bg-accent font-semibold text-accent-foreground enabled:hover:brightness-95 enabled:active:shadow-inner",
      },
      size: {
        default: "h-10 px-4 py-2",
        sm: "h-9 rounded-md px-3",
        lg: "h-11 rounded-md px-8",
        icon: "h-10 w-10",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
  VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    return <Comp className={cn(buttonVariants({ variant, size, className }))} ref={ref} {...props} />;
  },
);
Button.displayName = "Button";

// eslint-disable-next-line react-refresh/only-export-components
export { Button, buttonVariants };
