// WIT 协议页（流光 Luma）：浅色页面内嵌近黑代码窗，左侧接口索引，移动端顶部插入复制协议入口。
// 代码与复制内容来自 wit/site-plugin.wit，通过 scripts/sync-wit.mjs 同步为 src/wit-source.ts。
import { Scroll, signal, Text, token, View, windowSize } from "nsh";
import type { ScrollRef } from "nsh";
import { PageTop } from "../components/PageTop";
import { Button } from "../ui/Button";
import { Icon } from "../ui/Icon";
import { copyText } from "../store";
import { WIT_LINE_COUNT, WIT_SOURCE } from "../wit-source";
import { cx, FOCUS_RING, RADIUS, TOP_NAV_HEIGHT } from "../ui/tokens";
import { motionClass } from "../ui/motion";
import { isCompact, isPhone, safeBottom } from "../ui/responsive";

interface WitSection {
  id: string;
  label: string;
  detail: string;
  line: number;
}

const SECTIONS: WitSection[] = [
  { id: "package", label: "00 包与版本", detail: "package vitrine:site@1.0.0", line: 1 },
  { id: "types", label: "01 types", detail: "14 records · 6 enums", line: 4 },
  { id: "host", label: "02 host", detail: "8 个宿主能力", line: 274 },
  { id: "site-api", label: "03 site-api", detail: "9 个导出函数", line: 304 },
  { id: "world", label: "04 world", detail: "import host / export site-api", line: 337 },
];

const DISPLAY_LINES = WIT_SOURCE.replace(/\n$/, "").split("\n");
const RECORD_COUNT = 14;
const ENUM_COUNT = 6;
const FUNC_COUNT = 17;
const LINE_HEIGHT = 20;

type SyntaxKind = "plain" | "keyword" | "string" | "number" | "comment";

interface SyntaxPart {
  text: string;
  kind: SyntaxKind;
  at: number;
}

interface WitLine {
  no: number;
  parts: SyntaxPart[];
}

const KEYWORDS = new Set([
  "package",
  "interface",
  "world",
  "import",
  "export",
  "use",
  "record",
  "enum",
  "func",
  "type",
]);

/** 极简 WIT 行内高亮：注释 / 字符串 / 结构性关键字 / 数字，其余保持正文颜色。 */
function tokenizeLine(line: string): SyntaxPart[] {
  const trimmed = line.trimStart();
  if (trimmed.startsWith("//")) return [{ text: line, kind: "comment", at: 0 }];
  const parts: SyntaxPart[] = [];
  const re = /\/\/.*$|"(?:\\.|[^"])*"|\b\d[\d_]*\b|[A-Za-z][A-Za-z0-9-]*/g;
  let last = 0;
  let match: RegExpExecArray | null;
  const push = (text: string, kind: SyntaxKind, at: number) => parts.push({ text, kind, at });
  while ((match = re.exec(line)) !== null) {
    if (match.index > last) push(line.slice(last, match.index), "plain", last);
    const text = match[0];
    if (text.startsWith("//")) push(text, "comment", match.index);
    else if (text.startsWith('"')) push(text, "string", match.index);
    else if (/^\d/.test(text)) push(text, "number", match.index);
    else if (KEYWORDS.has(text)) push(text, "keyword", match.index);
    else push(text, "plain", match.index);
    last = match.index + text.length;
    if (text.startsWith("//")) break;
  }
  if (last < line.length) push(line.slice(last), "plain", last);
  return parts.length > 0 ? parts : [{ text: line, kind: "plain", at: 0 }];
}

const TOKENIZED_LINES: WitLine[] = DISPLAY_LINES.map((line, index) => ({
  no: index + 1,
  parts: tokenizeLine(line),
}));

function partColor(kind: SyntaxKind): string {
  if (kind === "keyword") return token("code-keyword");
  if (kind === "string") return token("code-string");
  if (kind === "number") return token("code-number");
  if (kind === "comment") return token("code-comment");
  return token("code-fg");
}

function StatBlock(props: { value: string; label: string }) {
  return (
    <View class="flex-1 gap-0.5">
      <Text class="text-[18px] font-bold text-foreground tracking-tight" style={{ fontVariant: ["tabular-nums"] }}>
        {props.value}
      </Text>
      <Text class="text-[10px] font-medium text-muted-foreground" style={{ letterSpacing: 0.6 }}>
        {props.label}
      </Text>
    </View>
  );
}

function TocButton(props: {
  section: WitSection;
  active: boolean;
  onPress: () => void;
  testID: string;
}) {
  return (
    <View
      class={cx(
        "w-full flex-row items-center gap-2 px-3 border",
        isPhone() ? "h-10" : "h-11",
        RADIUS.control,
        FOCUS_RING,
        motionClass("instant", "colors"),
        props.active
          ? "bg-card border-border"
          : "bg-transparent border-transparent hover:bg-accent active:scale-[0.99]",
      )}
      role="button"
      focusable
      accessibilityLabel={`跳转到 ${props.section.label}`}
      accessibilityState={{ selected: props.active }}
      testID={props.testID}
      onPress={props.onPress}
    >
      <View class={cx("w-1 h-4", RADIUS.tag, props.active ? "bg-highlight" : "bg-transparent")} />
      <View class="flex-1 gap-0.5 min-w-0">
        <Text class={cx("text-xs font-semibold", props.active ? "text-foreground" : "text-muted-foreground")} style={{ numberOfLines: 1 }}>
          {props.section.label}
        </Text>
        <Text class="text-[10px] text-muted-foreground" style={{ numberOfLines: 1 }}>
          {props.section.detail}
        </Text>
      </View>
    </View>
  );
}

/** 逐行渲染 WIT 源码：行号 001–340 + 语法着色；移动端用更紧凑的等宽字号与固定内容宽度配合横向滚动。 */
function WitCodeLines(props: { compact?: boolean }) {
  const compact = props.compact === true;
  return (
    <View class="py-2" style={compact ? { width: 900 } : undefined}>
      <Each of={TOKENIZED_LINES} key={(row) => row.no}>
        {(row) => (
          <View class="flex-row items-start" style={{ height: LINE_HEIGHT }}>
            <Text
              class="text-right text-code-line shrink-0 select-none"
              style={{
                width: 42,
                paddingRight: 12,
                fontFamily: token("font-mono"),
                fontSize: 11,
                lineHeight: LINE_HEIGHT,
                fontVariant: ["tabular-nums"],
              }}
            >
              {String(row().no).padStart(3, "0")}
            </Text>
            <View class="flex-1 flex-row items-start overflow-hidden">
              <Each of={row().parts} key={(part) => part.at}>
                {(part) => (
                  <Text
                    style={{
                      fontFamily: token("font-mono"),
                      fontSize: compact ? 11 : 12,
                      lineHeight: LINE_HEIGHT,
                      color: partColor(part().kind),
                      numberOfLines: 1,
                    }}
                  >
                    {part().text}
                  </Text>
                )}
              </Each>
            </View>
          </View>
        )}
      </Each>
    </View>
  );
}

export function WitPage() {
  let codeRef: ScrollRef | null = null;
  const activeSection = signal("types");

  const copyAll = () => void copyText(WIT_SOURCE, "完整 WIT 协议已复制");

  function jumpTo(section: WitSection) {
    activeSection.set(section.id);
    codeRef?.scrollTo({ x: 0, y: Math.max(0, (section.line - 1) * LINE_HEIGHT) + 6, animated: true });
  }

  const codeHeight = () =>
    isCompact()
      ? Math.max(180, Math.min(360, windowSize().height - TOP_NAV_HEIGHT - 520))
      : Math.max(360, windowSize().height - TOP_NAV_HEIGHT - 236);

  return (
    <View class="absolute inset-0 z-20 flex-col bg-background" testID="wit-page">
      <PageTop title="WIT 协议" subtitle="站点插件接口定义 · vitrine:site@1.0.0 · 宿主与插件共享的唯一契约">
        <Button
          label={isPhone() ? "复制协议" : "复制完整协议"}
          icon="copy"
          size="sm"
          variant="outline"
          onPress={copyAll}
          testID="wit-copy-top"
        />
      </PageTop>

      <Scroll class="flex-1" contentClass="items-center" testID="wit-scroll">
        <View
          class={isCompact() ? "flex-col items-stretch" : "flex-row items-start"}
          style={{
            width: "100%",
            maxWidth: isCompact() ? undefined : 1320,
            gap: isCompact() ? 12 : 22,
            paddingLeft: isCompact() ? (isPhone() ? 14 : 18) : 28,
            paddingRight: isCompact() ? (isPhone() ? 14 : 18) : 28,
            paddingTop: isCompact() ? 6 : 12,
            paddingBottom: (isCompact() ? 78 : 24) + safeBottom(),
          }}
        >
          {/* 桌面左侧接口索引 */}
          <If when={!isCompact()}>
            <View class="shrink-0 gap-1.5" style={{ width: 214 }}>
              <Text class="text-[11px] font-semibold text-muted-foreground px-3 pb-1" style={{ letterSpacing: 0.8 }}>
                接口索引
              </Text>
              <Each of={SECTIONS} key={(s) => s.id}>
                {(section) => (
                  <TocButton
                    section={section()}
                    active={activeSection() === section().id}
                    onPress={() => jumpTo(section())}
                    testID={`wit-toc-${section().id}`}
                  />
                )}
              </Each>
              <View class="gap-1.5 px-3 pt-4">
                <View class="h-px bg-border mb-1" />
                <Text class="text-[11px] font-medium text-foreground">源文件</Text>
                <Text class="text-[11px] text-muted-foreground" style={{ fontFamily: token("font-mono") }}>
                  wit/site-plugin.wit
                </Text>
                <Text class="text-[11px] text-muted-foreground" style={{ lineHeight: 18 }}>
                  插件只能通过 host 接口访问网络、存储与时间，不能直接触碰磁盘或系统环境。
                </Text>
              </View>
            </View>
          </If>

          <View class="flex-1 min-w-0" style={isCompact() ? undefined : { minWidth: 0 }}>
            {/* 移动端统计 + 横向索引 */}
            <If when={isCompact()}>
              <View class="gap-3 pb-3">
                <View class="flex-row items-center gap-2 px-1">
                  <StatBlock value={String(WIT_LINE_COUNT)} label="LINES" />
                  <StatBlock value={String(RECORD_COUNT)} label="RECORDS" />
                  <StatBlock value={String(ENUM_COUNT)} label="ENUMS" />
                  <StatBlock value={String(FUNC_COUNT)} label="FUNCS" />
                </View>
                <View class="flex-row flex-wrap gap-2">
                  <Each of={SECTIONS} key={(s) => s.id}>
                    {(section) => (
                      <View
                        class={cx(
                          "flex-row items-center px-3 border",
                          isPhone() ? "h-9" : "h-10",
                          RADIUS.control,
                          FOCUS_RING,
                          activeSection() === section().id
                            ? "bg-card border-border"
                            : "bg-transparent border-border",
                        )}
                        role="button"
                        focusable
                        accessibilityLabel={`跳转到 ${section().label}`}
                        testID={`wit-toc-${section().id}`}
                        onPress={() => jumpTo(section())}
                      >
                        <Text class={cx("text-xs font-medium", activeSection() === section().id ? "text-foreground" : "text-muted-foreground")}>
                          {section().label}
                        </Text>
                      </View>
                    )}
                  </Each>
                </View>
              </View>
            </If>

            {/* 近黑代码窗 */}
            <View
              class="w-full overflow-hidden bg-code-bg border border-code-border"
              style={{ height: codeHeight() + 44 + 50 }}
              testID="wit-code-panel"
            >
              <View
                class="flex-row items-center justify-between gap-3 px-4 bg-code-bar border-b border-code-border shrink-0"
                style={{ height: 44 }}
              >
                <View class="flex-row items-center gap-2 min-w-0">
                  <Icon name="file-text" size={14} tone="onMedia" />
                  <Text
                    class="text-xs font-medium text-code-fg"
                    style={{ fontFamily: token("font-mono"), numberOfLines: 1 }}
                  >
                    wit/site-plugin.wit
                  </Text>
                </View>
                <If when={!isCompact()}>
                  <Text class="text-[10px] font-medium text-code-comment shrink-0" style={{ letterSpacing: 0.5 }}>
                    {`${WIT_LINE_COUNT} LINES · ${RECORD_COUNT} RECORDS · ${ENUM_COUNT} ENUMS · ${FUNC_COUNT} FUNCS`}
                  </Text>
                </If>
                <If when={isCompact()}>
                  <View class="flex-row items-center gap-1.5 shrink-0">
                    <View class="size-2 rounded-full bg-success" />
                    <Text class="text-[10px] text-code-comment" style={{ fontFamily: token("font-mono") }}>
                      {`${WIT_LINE_COUNT} 行`}
                    </Text>
                  </View>
                </If>
              </View>

              <Scroll class="flex-1" ref={(r: ScrollRef | null) => { codeRef = r; }} testID="wit-code-scroll">
                <If when={isCompact()}>
                  {/* 移动端：保持固定行高（TOC 跳转精准），用横向滚动查看不换行的完整代码行。 */}
                  <Scroll
                    horizontal
                    scrollbar={false}
                    class="w-full"
                    style={{ height: WIT_LINE_COUNT * LINE_HEIGHT + 16 }}
                  >
                    <WitCodeLines compact />
                  </Scroll>
                </If>
                <If when={!isCompact()}>
                  <WitCodeLines />
                </If>
              </Scroll>

              <View
                class="flex-row items-center justify-between gap-3 px-4 bg-code-bar border-t border-code-border shrink-0"
                style={{ height: 50 }}
              >
                <Text
                  class="flex-1 text-[11px] text-code-comment"
                  style={{ fontFamily: token("font-mono"), numberOfLines: 1 }}
                >
                  {`package vitrine:site@1.0.0 · ${WIT_SOURCE.length} chars`}
                </Text>
                <Button
                  label={isPhone() ? "复制完整协议" : "复制完整协议"}
                  icon="copy"
                  size="sm"
                  variant="brass"
                  onPress={copyAll}
                  testID="wit-copy"
                />
              </View>
            </View>
          </View>
        </View>
      </Scroll>
    </View>
  );
}
