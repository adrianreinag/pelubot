import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { Slot } from "radix-ui"
import { cn } from "@/lib/utils"

// Etiquetas de estado en píldora con punto de color (estilo Cardan Ops).
const badgeVariants = cva(
  "inline-flex w-fit shrink-0 items-center justify-center gap-1.5 overflow-hidden rounded-full px-2.5 py-1 text-[.77rem] leading-none font-[560] tracking-normal whitespace-nowrap [&>svg]:hidden before:size-1.5 before:rounded-full before:bg-current before:content-['']",
  {
    variants: {
      variant: {
        default: "bg-primary-container text-on-primary-container",
        secondary: "bg-[#eff2f7] text-[#49546a] dark:bg-surface-container-high dark:text-on-surface-variant",
        success: "bg-success-container text-on-success-container",
        warning: "bg-tertiary-container text-on-tertiary-container",
        destructive: "bg-error-container text-on-error-container",
        outline: "border border-outline-variant text-on-surface-variant",
        ghost: "text-on-surface-variant",
        link: "text-primary underline-offset-4 hover:underline",
      },
    },
    defaultVariants: { variant: "default" },
  }
)

function Badge({ className, variant = "default", asChild = false, ...props }: React.ComponentProps<"span"> & VariantProps<typeof badgeVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : "span"
  return <Comp data-slot="badge" data-variant={variant} className={cn(badgeVariants({ variant }), className)} {...props} />
}

export { Badge, badgeVariants }
