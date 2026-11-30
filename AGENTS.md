# Repository Guidelines

- **Single source of truth for the MyLists contract**: all MyLists JSON v3 constants, enums, allowed statuses, Zod validation schemas, and
  file-chunking rules live in `src/lib/mylists-schema.ts`. Converters must never duplicate status/rating/limit rules.
- **Single source of truth for converters**: each external service is one self-contained module in `src/converters/<service>.ts` exporting a
  `ConverterDefinition`, registered once in `src/converters/index.ts`. The UI renders source cards, instructions, file accept filters,
  previews, and exports strictly from that registry.
- **100% client-side**: files are parsed and converted locally in the browser; never introduce backend endpoints or external file uploads.
- Keep tests beside their modules (`*.test.ts`).
- Keep converters pure and DOM-free (operate on `InputFile[]`) so they are fast and easy to unit-test.
- Never use the `Sparkles` icon from `lucide-react`.
- After completing a feature, fix, or refactor, provide a conventional commit message.
