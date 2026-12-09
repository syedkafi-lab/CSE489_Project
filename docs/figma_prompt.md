# NexaOps: Comprehensive Figma & Generative UI Design Prompt
> **Project**: NexaOps — SaaS Management & Talent OS Mobile App (CSE 489 Capstone)  
> **Target Tooling**: Figma AI, Galileo AI, FigJam, v0, Relume, Framer, and UI Design Systems  
> **Screen Specification**: Android / iOS Mobile (390 × 844 px / 360 × 800 px) • 8-pt Grid System • Material 3 / Modern B2B SaaS Aesthetic

---

## 1. Quick Copy-Paste: Master Turnkey Prompt

> *Copy and paste the prompt below directly into **Figma AI**, **Galileo AI**, **v0.dev**, or any generative UI tool to generate the complete 5-screen mobile design system.*

```text
Design a modern, high-contrast, dark-and-light blended enterprise B2B SaaS mobile application named "NexaOps" (a unified SaaS Operations, Project Tracking, WebRTC Video Interviews, and Talent OS). 

Screen Size: 390x844px (Mobile, iOS/Android compatible).
Aesthetic: Modern enterprise B2B (reminiscent of Linear, Vercel, and Stripe dashboards). Clean typography (Inter or SF Pro), subtle 1px slate borders, rounded corners (12px-16px for cards, 20px-24px for bottom navigation), crisp micro-interactions, high legibility.

Color Palette:
- Background Base: Dark Slate #0F172A (top bar & bottom nav) with crisp soft off-white #F8FAFC for main content surface.
- Primary Brand: Electric Indigo #4F46E5, light background tint #EEF2FF, border #C7D2FE.
- Success & Live Status: Emerald Green #10B981, light tint #ECFDF5.
- Urgent / Critical: Vivid Rose #F43F5E, light tint #FFF1F2.
- Warning / Queue: Amber #F59E0B, light tint #FFFBEB.
- Neutrals: #1E293B (cards dark), #334155 (borders), #64748B (secondary text), #0F172A (primary text).

Generate 5 core connected mobile screens and 2 modal overlays:

1. Screen 1 - Executive Overview Dashboard:
   - Universal Header: NexaOps gradient logo (Indigo to Emerald), instant search bar with placeholder "Search projects, teams...", department filter dropdown ("All Depts ▾"), active RBAC badge pill ("Super Admin" with purple shield), and notification bell with red badge (count: 3).
   - Timeframe Selector: Segmented pill toggle: "7D", "30D" (active black pill), "90D".
   - 2x2 Metric KPI Grid:
     * Card 1: "Active Users" 40.2K (+14.2% MoM in green badge, purple icon).
     * Card 2: "Open Apps" 339 (+18 new, emerald icon).
     * Card 3: "Interview Queue" 4 (3.1m avg wait in amber, video camera icon).
     * Card 4: "In-Prog Tasks" 40 (+8% MoM, red clipboard icon).
   - Interactive Bar Chart Card: "Dept Execution Velocity" comparing actual (Indigo #4F46E5) vs target (Emerald #34D399) across 5 departments (Eng 94%, Prod 90%, Mkt 84%, Sales 96%, Ops 89%). Note: "Tap bar to filter workspace".
   - Throughput & Hiring Curve Card: Indigo area curve with gradient fill and dashed green hiring line showing tasks shipped vs hires closed across 7 days with interactive touch tooltip.
   - Live Interview Queue Quick Box: Green operational beacon, Priya Nair (Staff Architect, ~4m wait, green "Call" button).
   - Bottom Navigation Bar (Dark Slate #0F172A): 5 icons with labels: Overview (Active, purple glow), Projects, Hiring, Meet, Chat.

2. Screen 2 - Project Tracking (Kanban Board):
   - Subheader: "Project Tracking", "6 initiatives active", toggle for "Board" (active) / "List", and "+ New Project" purple CTA button.
   - Horizontal Kanban Column Selector: "Backlog (1)", "In Progress (3)" (active purple pill), "Review (1)", "Done (1)".
   - Kanban Cards:
     * Card 1: "Zero-Trust Auth & SSO", ID "PRJ-101", "Engineering" chip, "High" amber priority tag, progress bar at 72% with "Nov 24", assignee avatar "ER" Elena Rostova, and an "Advance →" purple action button.
     * Card 2: "WebRTC Media Relay Edge", ID "PRJ-106", "Critical" rose priority, progress bar at 64%, assignee "LO" Liam O'Connor, and "Advance →" button.

3. Screen 3 - Talent Pipeline & Interview Queue:
   - Sub-tab Pills: "Live Queue (4)" (active purple), "Applicants (6)", "Apply Portal".
   - Virtual Lobby Hero Banner (Dark Slate #0F172A): Pulsating green dot, "VIRTUAL LOBBY ACTIVE", "4 Candidates Waiting in Queue (~11m avg wait)", and a high-contrast Emerald CTA button: "Call Next Candidate to WebRTC".
   - Candidate Cards:
     * Card 1: Position "#1", Priya Nair, "Staff Frontend Architect • Engineering", badge "Ready in Lobby", snippet: "9+ yrs building distributed React & WebRTC systems", timer "Est. wait: 4m", and button "🎥 Launch WebRTC".
     * Card 2: "#2", Lucas Meyer, "Senior Product Designer • Product", badge "Waiting", wait timer "12m", button "🎥 Launch WebRTC".

4. Screen 4 - WebRTC Video Meeting Room:
   - Meeting Header: Flashing red "REC • 05:42" recording badge, "Priya Nair (Staff Architect)", and "Encrypted Mesh" green badge.
   - Dual-Tile Video Stage:
     * Left Tile: Remote candidate feed with avatar "PN", name, and an animated 5-bar voice activity equalizer in emerald green.
     * Right Tile: Host live camera feed preview with label "You (CameraX)" and a blue "🖥 Sharing Screen" overlay badge.
   - In-Call Floating Control Bar (Dark Slate): Circular buttons for Mute/Unmute Mic, Camera On/Off, Screen Share (active blue), Switch Guest, and a red pill button "END".
   - Scorecard & In-Call Chat Drawer (White Card):
     * Tabs: "Interview Scorecard" (active) / "In-Call Chat (2)".
     * 1-5 Star Rating Pickers: "Technical Architecture" (5★ selected), "Communication Clarity" (5★ selected), "Culture & Ownership" (4★ selected).
     * Interviewer Notes field with text: "Strong grasp of WebRTC mesh topology and low-latency streaming."
     * Hiring Decision dropdown: "Strong Hire ▾".
     * CTA: Full-width Emerald button "Submit Evaluation & Advance Candidate".

5. Screen 5 - Team Messaging & Department Channels:
   - Horizontal Channel & DM Bar: "#engineering-core" (active purple pill, count: 2), "#hiring-sync" (count: 1), "Elena" (green online dot), "Marcus" (count: 3).
   - Chat Window: Header with "#engineering-core (24 members)" and black button "📹 Start Huddle".
   - Chat Stream:
     * Incoming bubble: Liam O'Connor: "WebRTC TURN server latency dropped by 38ms after edge patch!"
     * Incoming bubble: Elena Rostova: "Awesome work! Let's test with Priya during her live session."
     * Outgoing bubble (Purple): "I will launch the WebRTC room and bring her in from the lobby now."
     * Incoming simulated reply: Marcus Vance: "Candidate is ready in the queue!"
   - Message Composer Bar: Rounded input field with placeholder "Message #engineering-core..." and circular Indigo Send button.

6. Modal Overlay 1 - Centralized Notification Center:
   - Bottom sheet / modal with header "Notifications (3 new)", "Mark all read" link.
   - Category filter pills: "All", "Alerts", "Hiring", "Projects", "Messages".
   - Notification list items with unread indigo dots, category badges, timestamps, and deep-link click indicators.

7. Modal Overlay 2 - RBAC Role Access Simulator:
   - Dialog with header "RBAC Role Access Gate", listing 4 selectable roles: "Super Admin" (Alex Rivera), "Department Manager" (Elena Rostova), "HR Recruiter" (Marcus Vance), and "Employee" (Jordan Taylor) with description and permission badges.
```

---

## 2. Design System Tokens & Style Guide

Use these exact design tokens in Figma for styles, variables, and components:

### Color Tokens

```
// Surfaces & Backgrounds
surface-canvas:      #F8FAFC (Slate 50)
surface-card:        #FFFFFF (White)
surface-card-dark:   #1E293B (Slate 800)
surface-header-dark: #0F172A (Slate 900)
border-subtle:       #E2E8F0 (Slate 200)
border-dark:         #334155 (Slate 700)

// Brand Primary (Indigo)
primary-50:          #EEF2FF
primary-100:         #E0E7FF
primary-200:         #C7D2FE
primary-500:         #6366F1
primary-600:         #4F46E5 (Primary Brand)
primary-700:         #4338CA

// Success / Live (Emerald)
success-50:          #ECFDF5
success-200:         #A7F3D0
success-500:         #10B981 (Operational / Ready)
success-600:         #059669

// Critical / Urgent (Rose)
danger-50:           #FFF1F2
danger-200:          #FECDD3
danger-500:          #F43F5E (Critical Priority / REC / End Call)

// Warning / Latency (Amber)
warning-50:          #FFFBEB
warning-200:         #FDE68A
warning-500:         #F59E0B (Queue Wait / High Priority)

// Typography
text-primary:        #0F172A (Slate 900)
text-secondary:      #475569 (Slate 600)
text-muted:          #94A3B8 (Slate 400)
text-inverse:        #FFFFFF (White)
```

### Typography Scale (Inter / SF Pro Display)
* **Display / Hero**: 22px / Bold (Weight 800), -0.5px letter-spacing
* **Heading 1**: 18px / Bold (Weight 800), -0.3px letter-spacing
* **Heading 2**: 15px / SemiBold (Weight 700)
* **Heading 3 / Subhead**: 13px / SemiBold (Weight 600)
* **Body Regular**: 11px / Regular (Weight 400), line height 16px
* **Body Medium / Action**: 11px / SemiBold (Weight 600)
* **Caption / Meta**: 9px / Medium (Weight 500)
* **Monospace / ID**: 10px / SemiBold (Roboto Mono or SF Mono) for IDs like `PRJ-101`

### Corner Radii & Elevation
* **Tags & Small Badges**: `rounded-md` (6px)
* **Buttons & Inputs**: `rounded-xl` (10px - 12px)
* **Cards & Containers**: `rounded-2xl` (14px - 16px)
* **Phone Frame & Modals**: `rounded-3xl` (28px - 36px)
* **Avatars & Equalizer Bars**: `rounded-full` (9999px)
* **Shadow Soft**: `0 10px 15px -3px rgba(0, 0, 0, 0.06), 0 4px 6px -4px rgba(0, 0, 0, 0.04)`

---

## 3. Screen-by-Screen Component Prompts

### Frame 1: Executive Overview Dashboard
```text
Prompt for Frame 1:
Design an executive SaaS mobile dashboard (390x844px) with a dark top bar (#0F172A) containing a NexaOps gradient logo, a search bar ("Search projects, teams..."), department selector ("All Depts ▾"), RBAC badge ("Super Admin"), and notification bell with badge (3).
Below the header, render a timeframe toggle ("7D", "30D" active, "90D").
Create a 2x2 grid of metric cards:
- Active Users: 40.2K (+14.2% MoM)
- Open Applications: 339 (+18 new)
- Live Interview Queue: 4 (3.1m avg wait)
- In-Progress Tasks: 40 (+8% MoM)
Add an interactive bar chart card showing "Department Execution Velocity" with actual vs target bars across Engineering (94%), Product (90%), Marketing (84%), Sales (96%), and Ops (89%).
Add a live queue card showing Priya Nair waiting with an emerald "Call" button.
Include a sticky 5-tab dark bottom navigation bar highlighting "Overview".
```

### Frame 2: Project Tracking (Kanban Board)
```text
Prompt for Frame 2:
Design a mobile Kanban board for sprint project tracking (390x844px).
Top sub-header shows "Project Tracking (6 initiatives)", a toggle for "Board" / "List", and a "+ New Project" purple CTA.
Include horizontal scrolling column pills: "Backlog (1)", "In Progress (3)" (active indigo pill), "Review (1)", "Done (1)".
Render high-fidelity project cards:
- Card 1: Title "Zero-Trust Auth & SSO Gateway", ID "PRJ-101", "Engineering" chip, "High" amber priority tag, progress bar at 72%, assignee avatar "ER" (Elena Rostova), and an "Advance →" action button.
- Card 2: Title "WebRTC Media Relay Edge", ID "PRJ-106", "Critical" rose priority tag, progress bar at 64%, assignee avatar "LO" (Liam O'Connor), and "Advance →" action button.
Sticky bottom navigation bar with "Projects" active.
```

### Frame 3: Talent Pipeline & Virtual Interview Queue
```text
Prompt for Frame 3:
Design a mobile recruitment and interview queueing screen (390x844px).
Sub-tab bar with 3 segments: "Live Queue (4)" (active), "Applicants (6)", "Apply Portal".
Include a prominent dark hero card for the "Virtual Interview Lobby" featuring a pulsating green operational dot, text "4 Candidates Waiting in Queue (~11m avg latency)", and an emerald CTA button: "Call Next Candidate to WebRTC".
Below the banner, display queued candidate cards:
- Candidate #1: "Priya Nair", role "Staff Frontend Architect • Engineering", badge "Ready in Lobby", experience snippet, wait timer "Est. wait: 4m", and a button "🎥 Launch WebRTC".
- Candidate #2: "Lucas Meyer", role "Senior Product Designer • Product", badge "Waiting", wait timer "12m", and "🎥 Launch WebRTC" button.
Bottom navigation bar with "Hiring" active.
```

### Frame 4: WebRTC Video Meeting Room
```text
Prompt for Frame 4:
Design a mobile WebRTC video interview screen with a dark slate background (#0F172A).
Header shows a flashing red badge "REC • 05:42", active candidate "Priya Nair (Staff Architect)", and a green "Encrypted Mesh" badge.
Create a dual-tile video layout:
- Left tile: Candidate stream with avatar "PN", name label, and an animated 5-bar voice activity equalizer in green.
- Right tile: Host camera preview with label "You (CameraX)" and a blue "🖥 Sharing Screen" badge overlay.
Center a floating in-call dock with 5 buttons: Mic toggle, Video toggle, Screen share, Switch guest, and a red pill button "END".
In the bottom half, display a white scorecard drawer with tabs "Interview Scorecard" (active) and "In-Call Chat (2)".
Include 1-5 star rating selectors for Technical, Communication, and Culture; an Interviewer Notes field; a Hiring Decision dropdown ("Strong Hire ▾"); and an emerald button "Submit Evaluation & Advance Candidate".
Bottom navigation bar with "Meet" active.
```

### Frame 5: Team Messaging & Department Channels
```text
Prompt for Frame 5:
Design a mobile team chat screen (390x844px).
Top horizontal pill selector for channels and DMs: "#engineering-core" (active indigo pill, 2 unread), "#hiring-sync" (1 unread), "Elena" (green online dot), "Marcus" (3 unread).
Chat window with header "#engineering-core (24 members)" and a "📹 Start Huddle" button.
Display chat bubbles:
- Incoming from Liam O'Connor: "WebRTC TURN server latency dropped by 38ms after edge patch!"
- Incoming from Elena Rostova: "Awesome work! Let's test with Priya during her live session."
- Outgoing from You (indigo bubble): "I will launch the WebRTC room and bring her in from the lobby now."
- Incoming auto-reply from Marcus Vance: "Candidate is ready in the queue!"
Bottom composer bar with text input "Message #engineering-core..." and an indigo Send button.
Bottom navigation bar with "Chat" active.
```

---

## 4. Figma Auto-Layout & Component Structure Guide

When translating these prompts into Figma components, organize your file structure as follows:

```
NexaOps Figma Design File
├── 📱 01. Covers & Flow Overview
├── 🎨 02. Foundations (Colors, Typography, Elevation, Grids)
├── 🧩 03. Components & Atoms
│   ├── Buttons (Primary, Secondary, Ghost, Danger, Icon-Only)
│   ├── Metric Cards (KPI 2x2 variants)
│   ├── Project Cards (Kanban Card with Progress & Priority tags)
│   ├── Candidate Cards (Queue variant & Pipeline variant)
│   ├── Video Tiles (Remote Feed with Equalizer + Host CameraX Feed)
│   ├── In-Call Dock (Mic, Cam, Screen, End)
│   ├── Message Bubbles (Incoming Slate vs Outgoing Indigo)
│   └── Top Bar & Bottom Navigation Bar
└── 📲 04. Mobile Screen Frames (390x844)
    ├── Screen 1: Executive Dashboard
    ├── Screen 2: Project Tracking (Kanban)
    ├── Screen 3: Talent Pipeline & Queue
    ├── Screen 4: WebRTC Video Room
    ├── Screen 5: Team Messaging
    ├── Modal 1: Centralized Notifications
    └── Modal 2: RBAC Role Gate Switcher
```
