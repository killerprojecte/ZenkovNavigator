## UI Pro Max Stack Guidelines
**Stack:** shadcn | **Query:** sidebar map slider controls
**Source:** stacks/shadcn.csv | **Found:** 3 results

### Result 1
- **Category:** Sidebar
- **Guideline:** Use Sidebar for navigation
- **Description:** Sidebar component for app navigation
- **Do:** Sidebar for main app navigation
- **Don't:** Custom sidebar implementation
- **Code Good:** <SidebarProvider><Sidebar><SidebarContent>
- **Code Bad:** <div className="w-64 fixed">
- **Severity:** Medium
- **Docs URL:** https://ui.shadcn.com/docs/components/sidebar
- **Applies To:** shadcn cli 4; base=base|radix|aria
- **Status:** active
- **Verified At:** 2026-08-13

### Result 2
- **Category:** Sidebar
- **Guideline:** Wrap in SidebarProvider
- **Description:** Use SidebarProvider for sidebar state management
- **Do:** SidebarProvider at layout level
- **Don't:** Sidebar without provider
- **Code Good:** <SidebarProvider><Sidebar></SidebarProvider>
- **Code Bad:** <Sidebar> without provider
- **Severity:** High
- **Docs URL:** https://ui.shadcn.com/docs/components/sidebar
- **Applies To:** shadcn cli 4; base=base|radix|aria
- **Status:** active
- **Verified At:** 2026-08-13

### Result 3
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
