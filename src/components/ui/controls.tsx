import * as React from 'react'
import { Slot, Switch as SwitchPrimitive, Checkbox as CheckboxPrimitive, Slider as SliderPrimitive } from 'radix-ui'
import { cva, type VariantProps } from 'class-variance-authority'
import { Check } from 'lucide-react'
import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'
export function cn(...inputs:ClassValue[]){return twMerge(clsx(inputs))}
const buttonVariants=cva('zn-button',{variants:{variant:{default:'zn-primary',outline:'zn-outline',ghost:'zn-ghost'},size:{default:'',icon:'zn-icon'}},defaultVariants:{variant:'default',size:'default'}})
export function Button({className,variant,size,asChild=false,...props}:React.ComponentProps<'button'>&VariantProps<typeof buttonVariants>&{asChild?:boolean}){
  const Component=asChild?Slot.Root:'button'
  return <Component data-slot="button" className={cn(buttonVariants({variant,size}),className)} {...props}/>
}
export function Switch({className,...props}:React.ComponentProps<typeof SwitchPrimitive.Root>){
  return <SwitchPrimitive.Root data-slot="switch" className={cn('zn-switch',className)} {...props}><SwitchPrimitive.Thumb className="zn-switch-thumb"/></SwitchPrimitive.Root>
}
export function Checkbox({className,...props}:React.ComponentProps<typeof CheckboxPrimitive.Root>){
  return <CheckboxPrimitive.Root data-slot="checkbox" className={cn('zn-check',className)} {...props}><CheckboxPrimitive.Indicator><Check size={14}/></CheckboxPrimitive.Indicator></CheckboxPrimitive.Root>
}
export function Slider({className,label,...props}:React.ComponentProps<typeof SliderPrimitive.Root>&{label:string}){
  return <SliderPrimitive.Root className={cn('zn-slider',className)} {...props}><SliderPrimitive.Track className="zn-track"><SliderPrimitive.Range className="zn-range"/></SliderPrimitive.Track><SliderPrimitive.Thumb className="zn-thumb" aria-label={label}/></SliderPrimitive.Root>
}
