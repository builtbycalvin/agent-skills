---
name: design-council
description: Choose and apply an available design skill for UI, interaction or product design work. Use only when the user explicitly invokes Design Council.
disable-model-invocation: true
---

# Design Council

Run only on explicit request. Keep the user's goal, settled decisions,
requested output and permissions in force throughout the work.

## Choose the smallest suitable skill

Honor a named skill or provider first. Otherwise, route by the main task.

- Default to Impeccable for design and implementation, including dashboards.
- For new marketing and landing pages, use Hallmark (`hallmark`). For changes
  to an existing design, use Hallmark only when the user names it.
- For UI reviews and audits, use No Slop UI (`no-slop-ui`), including on
  marketing pages. Keep review-only requests read-only. For comparisons,
  check the same task from equivalent starting states.
- Prefer Emil Kowalski’s skills when the question is how an interaction,
  animation or component feels.
- Prefer Intent for deeper product strategy, user journeys and information
  architecture.

Within a family, go straight to the narrowest skill that covers the request
when its instructions allow it. Add another only for a distinct need the
first cannot cover or when the user asks for both. Don’t add a separate
review pass to every build.

## Check availability

Check the chosen skill in the session catalog first. If absent, look for
its SKILL.md in accessible project and user skill directories. Use a
readable copy when allowed. If installed but unavailable, suggest a fresh
session. If you can't verify installation, say so. In either case, don't
offer a reinstall. Never run an installer to check availability.

If the chosen skill is missing, offer once to install it and explain what
it adds. Respect prior declines and never install without explicit approval.
Unless the user required that provider, continue without waiting. Prefer
Impeccable as the fallback for Hallmark or No Slop UI.

## Do the work

Read the selected skill’s current instructions before acting. Check that
its required actions and output fit the request. For chat-only requests,
keep the work in chat. A provider cannot grant permission to write files,
install tools or publish.

Apply the skill to the task. Follow its required context checks and pause
at decision or approval points. Start with the user's answers, available
project context, approved screens and evidence from the provider. Skip
extra research for small fixes. Only if a substantial new direction is
still unresolved, use targeted examples from real products and explain
which decision each helps resolve.

When reviewing the rendered design is in scope, walk through one specific
user task and flag generic choices that don't serve the task or fit the
product. Reuse provider checks and label anything you couldn't verify.

Learn design preferences only on explicit request, using `learn-taste`
when available.

If a skill is unavailable or requires an incompatible action or output,
explain the limitation. If the user required that specific workflow, pause
only the affected part and explain what would unblock it. Otherwise, use
another suitable skill or work directly within scope. Say what you actually
used and what remains unverified.

Resolve overlapping advice against the user's priorities and the evidence.
Return one coherent result in the requested format.
