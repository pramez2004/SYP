---
name: chaad-baad-mobile-design
description: Design, specify, or review Chaad Baad's Expo React Native UI. Use for native screens and components, navigation and interaction design, accessibility reviews, and English/Nepali or five-theme UI. Backend-only work is outside this skill's scope.
---

# Chaad Baad mobile design

Read the assigned scope and repository instructions. Find the existing screen, typed route, relevant shared components, and the data that drives the flow before proposing changes. Follow the project's engineering roles and approval workflow. This skill supplies design guidance. Implementation requires a separate assignment where the current scope is design or review.

## Design the next decision

Aim for a polished commercial mobile experience grounded in the choices people make in Chaad Baad.

- Make the user's next decision obvious through layout, typography, spacing, and one primary action per state. Use a clear, consistent visual hierarchy and preserve predictable navigation and back behavior.
- Let Nepali dates, language, and relevant community practices give the interface its identity. Check whose tradition a statement, image, or term represents. Use respectful, relevant imagery where it helps the user understand the content.
- Give each journey a composition that suits the task. A calendar needs a readable grid and agenda. A product needs price, stock, and purchase information together. A ceremony can use an editorial layout with meaningful steps. A queue should surface status and the next supported action.
- Give cards, gradients, and motion a purpose. A card can group related information or an action. Repeated cards, heavy gradients, glass effects, and decorative labels can dilute hierarchy. Use them with restraint where they support the content.
- Preserve the existing native theme and component system, all five palettes, and localized copy and semantics. Keep displayed suggestions, pending actions, and confirmed outcomes distinct. Tie transaction and booking states to their authoritative data.

## Load the relevant reference

- Read [Native design](references/native-design.md) for source anchors, navigation, responsive layout, English and Nepali, accessibility, and motion.
- Read [Product journeys](references/journeys.md) for screen patterns, cultural attribution, data boundaries, and representative edge cases.

## Design handoff

Record the **user task and existing route**, then describe the proposed reading order and primary action. Name the **reusable components and tokens** and the **data fields or response** that govern each state. Specify **English and Nepali labels**, including accessible names. List interaction states, accessible role/state/value and focus behavior, and what the user can do after a failure, rejection, or interruption. Define observable acceptance criteria and identify which checks require a physical Android or iOS device. Keep static findings and results observed on devices distinct.
