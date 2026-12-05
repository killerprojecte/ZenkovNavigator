## UI Pro Max Stack Guidelines
**Stack:** shadcn | **Query:** neutral accessible tabs map controls direct interaction
**Source:** stacks/shadcn.csv | **Found:** 3 results

### Result 1
- **Category:** A11y
- **Guideline:** Provide labels
- **Description:** Use FieldLabel or an explicit accessible name
- **Do:** Associate visible labels with form controls
- **Don't:** Placeholder as only label
- **Code Good:** <FieldLabel htmlFor='email'>Email</FieldLabel><Input id='email'/>
- **Code Bad:** <Input placeholder="Email"/>
- **Severity:** High
- **Docs URL:** https://ui.shadcn.com/docs/components/field
- **Applies To:** shadcn cli 4; base=base|radix|aria
- **Status:** active
- **Verified At:** 2026-08-13

### Result 2
- **Category:** Tabs
- **Guideline:** Use Tabs for content switching
- **Description:** Tabs component for tabbed interfaces
- **Do:** Tabs for related content sections
- **Don't:** Custom tab implementation
- **Code Good:** <Tabs><TabsList><TabsTrigger><TabsContent>
- **Code Bad:** <div onClick={() => setTab(...)}
- **Severity:** Medium
- **Docs URL:** https://ui.shadcn.com/docs/components/tabs
- **Applies To:** shadcn cli 4; base=base|radix|aria
- **Status:** active
- **Verified At:** 2026-08-13

### Result 3
- **Category:** Tabs
- **Guideline:** Set default tab value
- **Description:** Specify defaultValue for initial tab
- **Do:** defaultValue on Tabs component
- **Don't:** No default leaving first tab
- **Code Good:** <Tabs defaultValue="account">
- **Code Bad:** <Tabs> without defaultValue
- **Severity:** Low
- **Docs URL:** https://ui.shadcn.com/docs/components/tabs
- **Applies To:** shadcn cli 4; base=base|radix|aria
- **Status:** active
- **Verified At:** 2026-08-13
