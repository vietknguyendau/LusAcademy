import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 rounded-full font-semibold transition-[background-color,transform,box-shadow] active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-5 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary: "bg-navy-800 text-cream-50 hover:bg-navy-700 shadow-sm",
        accent: "bg-mustard-500 text-navy-950 hover:bg-mustard-400 shadow-sm",
        outline: "border-2 border-navy-800/15 bg-white text-navy-800 hover:border-navy-800/40",
        ghost: "text-navy-800 hover:bg-navy-800/5",
        danger: "bg-danger text-white hover:bg-danger/90",
      },
      size: {
        md: "h-11 px-5 text-sm",
        lg: "h-14 px-6 text-base w-full",   // thumb-sized for phones
        icon: "size-11",
      },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export function Button({ className, variant, size, asChild = false, ...props }: ButtonProps) {
  const Comp = asChild ? Slot : "button";
  return <Comp className={cn(buttonVariants({ variant, size, className }))} {...props} />;
}

export { buttonVariants };
