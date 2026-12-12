import { describe, expect, it } from "vitest";
import {
  ALL_17_WIDGET_FIXTURES,
  ALL_17_WIDGET_PROPS,
  buildWidgetTurnSseBody,
} from "../../e2e/fixtures/all-17-widgets-a2ui";
import { createRagProcessor } from "@/lib/a2ui/catalog";
import {
  A2uiEventSchema,
  ALL_WIDGET_SCHEMAS,
  CourseAnswerEventSchema,
  CUSTOM_CATALOG_ID,
  LessonStateEventSchema,
  PROTOCOL_VERSION,
  WIDGET_NAMES,
  WIDGETS_SURFACE_ID,
} from "@/lib/a2ui/schemas";

describe("all-17-widgets-a2ui E2E fixture contract", () => {
  it("covers all 17 canonical WIDGET_NAMES in exact order", () => {
    expect(ALL_17_WIDGET_FIXTURES).toHaveLength(17);
    expect(ALL_17_WIDGET_FIXTURES.map((item) => item.name)).toEqual([...WIDGET_NAMES]);
    expect(Object.keys(ALL_17_WIDGET_PROPS)).toEqual([...WIDGET_NAMES]);
  });

  for (const fixture of ALL_17_WIDGET_FIXTURES) {
    it(`validates ${fixture.name} against ALL_WIDGET_SCHEMAS and STRICT A2UI MessageProcessor`, () => {
      const schema = ALL_WIDGET_SCHEMAS[fixture.name];
      const parsed = schema.safeParse(fixture.props);
      expect(
        parsed.success,
        parsed.success ? "" : JSON.stringify(parsed.error.issues, null, 2),
      ).toBe(true);

      const [createSurfaceMsg, updateComponentsMsg] = fixture.messages;
      expect(createSurfaceMsg).toEqual({
        version: PROTOCOL_VERSION,
        createSurface: {
          surfaceId: WIDGETS_SURFACE_ID,
          catalogId: CUSTOM_CATALOG_ID,
        },
      });
      expect(updateComponentsMsg.version).toBe(PROTOCOL_VERSION);
      expect(updateComponentsMsg.updateComponents.surfaceId).toBe(WIDGETS_SURFACE_ID);

      const processor = createRagProcessor(() => undefined);
      processor.processMessages(
        fixture.messages as unknown as Parameters<typeof processor.processMessages>[0],
      );

      const surface = processor.getSurfaces().get(WIDGETS_SURFACE_ID);
      expect(surface, `Expected surface ${WIDGETS_SURFACE_ID} for ${fixture.name}`).toBeDefined();
      const componentModel = surface?.componentsModel.get(fixture.componentId);
      expect(componentModel, `Missing component model ${fixture.componentId}`).toBeDefined();
      expect(componentModel?.type).toBe(fixture.name);

      const sse = buildWidgetTurnSseBody(fixture);
      expect(sse).toContain("event: a2ui\n");
      expect(sse).toContain("event: done\n");
      expect(sse).toContain(`"component":"${fixture.name}"`);

      // Validate every SSE event payload emitted by buildWidgetTurnSseBody against real wire schemas.
      for (const block of sse.trim().split("\n\n")) {
        const lines = block.split("\n");
        const event = lines.find((l) => l.startsWith("event: "))?.slice("event: ".length);
        const dataLine = lines.find((l) => l.startsWith("data: "))?.slice("data: ".length);
        if (!event || !dataLine) continue;
        const parsedJson = JSON.parse(dataLine) as unknown;
        if (event === "lesson_state") {
          expect(LessonStateEventSchema.safeParse(parsedJson).success).toBe(true);
        } else if (event === "answer") {
          expect(CourseAnswerEventSchema.safeParse(parsedJson).success).toBe(true);
        } else if (event === "a2ui") {
          expect(A2uiEventSchema.safeParse(parsedJson).success).toBe(true);
        }
      }
    });
  }
});
