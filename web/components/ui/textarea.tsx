import * as React from "react"
import { cn } from "cn"

import { FIELD_CLASS } from "@/lib/fields"

function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(FIELD_CLASS, "flex field-sizing-content min-h-16 resize-none py-2 text-base disabled:cursor-not-allowed md:text-sm", className)}
      {...props}
    />
  )
}

export { Textarea }
