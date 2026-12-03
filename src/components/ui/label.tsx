import * as React from "react";
import * as LabelPrimitive from "@radix-ui/react-label";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";
import { getArabicTranslation } from "@/utils/translations";

const labelVariants = cva("text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70");

const Label = React.forwardRef<
  React.ElementRef<typeof LabelPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof LabelPrimitive.Root> & VariantProps<typeof labelVariants>
>(({ className, children, ...props }, ref) => {
  let translation: string | undefined;
  let text = children;

  if (typeof children === 'string') {
    if (children.includes(' / ')) {
      const parts = children.split(' / ');
      text = parts[0];
      translation = parts[1];
    } else {
      translation = getArabicTranslation(children);
    }
  }

  if (typeof text === 'string' && translation) {
      return (
        <span className="flex flex-wrap items-center gap-x-2">
          <LabelPrimitive.Root ref={ref} className={cn(labelVariants(), className)} {...props}>{text}</LabelPrimitive.Root>
          <details className="relative" onKeyDown={event => {
            if (event.key === "Escape" && event.currentTarget.open) {
              event.preventDefault();
              event.stopPropagation();
              event.currentTarget.open = false;
            }
          }}>
            <summary aria-label={`Traduction arabe : ${text}`} className="flex min-h-6 min-w-6 cursor-pointer list-none items-center justify-center rounded-full border border-primary/20 bg-primary/10 text-xs font-bold text-primary focus-visible:outline focus-visible:outline-2">
              <span lang="ar" aria-hidden="true">ع</span>
            </summary>
            <span lang="ar" dir="rtl" className="absolute start-0 top-full z-30 mt-1 w-max max-w-40 whitespace-normal rounded bg-slate-800 p-2 text-xs text-white shadow-lg">{translation}</span>
          </details>
        </span>
      );
  }
  
  return (
    <LabelPrimitive.Root ref={ref} className={cn(labelVariants(), className)} {...props}>
        {children}
    </LabelPrimitive.Root>
  );
});
Label.displayName = LabelPrimitive.Root.displayName;

export { Label };
