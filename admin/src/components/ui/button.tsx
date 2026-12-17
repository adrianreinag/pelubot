import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { Slot } from "radix-ui"
import { cn } from "@/lib/utils"

// Botones Material 3: forma de píldora, planos, con capa de estado (state-layer) en vez de sombras.
const buttonVariants = cva(
  "state-layer inline-flex shrink-0 items-center justify-center gap-2 rounded-full type-label-lg whitespace-nowrap transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40 disabled:pointer-events-none disabled:opacity-40 aria-invalid:ring-destructive/30 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-[18px]",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground",
        tonal: "bg-secondary-container text-on-secondary-container",
        destructive: "bg-error text-[var(--md-on-error)]",
        outline: "border border-outline text-primary bg-transparent",
        secondary: "bg-surface-container-high text-on-surface",
        ghost: "text-primary bg-transparent",
        link: "text-primary underline-offset-4 hover:underline before:hidden",
      },
      size: {
        default: "h-10 px-6 has-[>svg]:pl-4",
        xs: "h-7 gap-1 px-3 type-label-md [&_svg:not([class*='size-'])]:size-3.5",
        sm: "h-8 gap-1.5 px-4 has-[>svg]:pl-3",
        lg: "h-12 px-8 has-[>svg]:pl-6",
        icon: "size-10",
        "icon-xs": "size-7 [&_svg:not([class*='size-'])]:size-3.5",
        "icon-sm": "size-8",
        "icon-lg": "size-12",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  asChild = false,
  ...props
}: React.ComponentProps<"button"> & VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : "button"
  return <Comp data-slot="button" data-variant={variant} data-size={size} className={cn(buttonVariants({ variant, size, className }))} {...props} />
}

export { Button, buttonVariants }
