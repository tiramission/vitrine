// 界面组件总览（Prism）：展示 src/ui 控件层的全部变体、尺寸与状态，供设计评审与回归检查。
import type { JSX } from "nsh";
import { Scroll, signal, Text, token, View } from "nsh";
import { PageTop } from "../components/PageTop";
import { navigate } from "../store";
import { Button, IconButton } from "../ui/Button";
import { Field, Input, SearchInput } from "../ui/Input";
import { Select } from "../ui/Select";
import { Switch } from "../ui/Switch";
import { Segmented } from "../ui/Segmented";
import { Progress, Slider } from "../ui/Slider";
import { Banner, Badge, EmptyState, ErrorState, Skeleton, Spinner, Surface } from "../ui/Feedback";
import { Dialog } from "../ui/Dialog";
import { toast } from "../ui/Toast";
import { cx, RADIUS } from "../ui/tokens";
import { isCompact, safeBottom } from "../ui/responsive";

function Demo(props: { title: string; children?: JSX.Element }) {
  return (
    <View class="gap-2">
      <View class="flex-row items-center gap-2">
        <View class="size-1.5 rounded-full bg-primary" />
        <Text class="text-xs font-bold text-muted-foreground" style={{ letterSpacing: 0.4 }}>{props.title}</Text>
      </View>
      <Surface class="p-5 gap-3.5">{props.children}</Surface>
    </View>
  );
}

function Swatch(props: { label: string; color: string; onDark?: boolean }) {
  return (
    <View class="flex-1 min-w-32 gap-1.5">
      <View class="h-14 rounded-2xl border border-border/60" style={{ backgroundColor: props.color }} />
      <Text class="text-xs font-bold text-foreground">{props.label}</Text>
      <Text class="text-[11px] text-muted-foreground">{props.color}</Text>
    </View>
  );
}

export function GalleryPage() {
  const selectVal = signal<string | null>("b");
  const switchVal = signal(true);
  const segVal = signal("system");
  const sliderVal = signal(40);
  const textVal = signal("Vitrine 橱窗");
  const searchVal = signal("城市夜景");
  const dialogOpen = signal(false);

  return (
    <View class="absolute inset-0 z-20 flex flex-col bg-background" testID="gallery-page">
      <PageTop title="界面组件总览" subtitle="棱镜 Prism 设计系统：src/ui 控件层的全部变体、尺寸与状态（设计评审 / 回归用）。">
        <Button label="返回设置" variant="outline" size="sm" icon="arrow-left" onPress={() => navigate({ name: "settings" })} testID="gallery-back" />
      </PageTop>
      <Scroll class="flex-1" contentClass="items-center" testID="gallery-scroll">
        <View
          class="w-full max-w-4xl gap-5"
          style={{
            paddingLeft: isCompact() ? 16 : 32,
            paddingRight: isCompact() ? 16 : 32,
            paddingTop: isCompact() ? 4 : 6,
            paddingBottom: isCompact() ? 104 + safeBottom() : 40,
          }}
        >
          <Demo title="棱镜色板 · Prism Palette（当前主题）">
            <View class="flex-row flex-wrap gap-3">
              <Swatch label="雾白 background" color={token("background")} />
              <Swatch label="墨黑 foreground" color={token("foreground")} />
              <Swatch label="电光钴蓝 primary" color={token("primary")} />
              <Swatch label="橘红 highlight" color={token("highlight")} />
              <Swatch label="石色 secondary" color={token("secondary")} />
            </View>
          </Demo>
          <Demo title="Button · 变体（md）">
            <View class="flex-row items-center gap-2 flex-wrap">
              <Button label="主要" variant="primary" />
              <Button label="次要" variant="secondary" />
              <Button label="描边" variant="outline" />
              <Button label="幽灵" variant="ghost" />
              <Button label="橘红" variant="brass" icon="archive" />
              <Button label="白板" variant="plate" icon="check" />
              <Button label="危险" variant="danger" icon="trash-2" />
            </View>
          </Demo>
          <Demo title="Button · 尺寸与状态">
            <View class="flex-row items-center gap-2 flex-wrap">
              <Button label="小号" size="sm" icon="play" />
              <Button label="中号" size="md" icon="play" />
              <Button label="大号" size="lg" icon="play" />
              <Button label="禁用" disabled />
              <Button label="加载中" loading />
              <Button label="已选中" variant="outline" selected icon="check" />
              <Button label="仅文本" variant="ghost" />
            </View>
          </Demo>
          <Demo title="IconButton">
            <View class="flex-row items-center gap-2 flex-wrap">
              <IconButton icon="refresh-cw" label="刷新" variant="outline" />
              <IconButton icon="settings" label="设置" variant="ghost" />
              <IconButton icon="trash-2" label="删除" variant="danger" />
              <IconButton icon="x" label="关闭（小）" size="sm" />
              <IconButton icon="check" label="大号" size="lg" variant="outline" />
              <IconButton icon="download" label="选中态" variant="secondary" selected />
              <IconButton icon="play" label="禁用" disabled />
            </View>
          </Demo>
          <Demo title="Input / Field / SearchInput（胶囊）">
            <Field label="普通输入" description="用于短文本或密码输入。">
              <Input value={textVal()} onChange={(v) => textVal.set(v)} placeholder="输入内容" accessibilityLabel="示例输入" />
            </Field>
            <Field label="校验失败" error="代理地址格式无效，应为 http://host:port 或 socks5://host:port">
              <Input value="not-a-url" onChange={() => {}} invalid accessibilityLabel="错误示例" />
            </Field>
            <Field label="禁用">
              <Input value="不可编辑" onChange={() => {}} disabled accessibilityLabel="禁用示例" />
            </Field>
            <SearchInput value={searchVal()} onChange={(v) => searchVal.set(v)} placeholder="搜索标题、标签…" />
          </Demo>
          <Demo title="Select / Switch / Segmented">
            <View class="flex-row items-center gap-4 flex-wrap">
              <Select
                value={selectVal()}
                items={[
                  { value: "a", title: "256 MB" },
                  { value: "b", title: "1 GB" },
                  { value: "c", title: "4 GB", disabled: true },
                ]}
                onChange={(v) => selectVal.set(v)}
                accessibilityLabel="示例下拉"
              />
              <Switch checked={switchVal()} onChange={(v) => switchVal.set(v)} label="示例开关">
                <Text class="text-sm font-semibold text-foreground">{switchVal() ? "已开启" : "已关闭"}</Text>
              </Switch>
              <Segmented
                value={segVal()}
                options={[
                  { value: "system", label: "跟随系统", icon: "monitor" },
                  { value: "light", label: "浅色", icon: "sun" },
                  { value: "dark", label: "深色", icon: "moon" },
                ]}
                onChange={(v) => segVal.set(v)}
                accessibilityLabel="示例分段选择"
              />
            </View>
          </Demo>
          <Demo title="Slider / Progress（钴蓝）">
            <Slider value={sliderVal()} min={0} max={100} step={1} onChange={(v) => sliderVal.set(v)} accessibilityLabel="示例滑块" />
            <Text class="text-xs text-muted-foreground">{`滑块值：${sliderVal()}`}</Text>
            <View class="gap-2">
              <Progress value={25} accessibilityLabel="进度 25%" />
              <Progress value={68} accessibilityLabel="进度 68%" />
              <Progress value={100} accessibilityLabel="进度 100%" />
            </View>
          </Demo>
          <Demo title="Badge">
            <View class="flex-row items-center gap-2 flex-wrap">
              <Badge label="中性" />
              <Badge tone="primary" icon="check" label="钴蓝" />
              <Badge tone="highlight" icon="archive" label="橘红" />
              <Badge tone="success" icon="circle-check" label="成功" />
              <Badge tone="warning" icon="lock" label="提醒" />
              <Badge tone="danger" icon="circle-alert" label="错误" />
              <View class="px-3 py-2 bg-scrim rounded-2xl">
                <Badge tone="overlay" icon="zoom-in" label="叠加在媒体上" />
              </View>
            </View>
          </Demo>
          <Demo title="Banner / Toast / Dialog">
            <Banner tone="info" message="信息提示条：插件网络请求只会发往其清单声明的域名。" />
            <Banner tone="warning" message="警告提示条：这是一次降级安装。" />
            <Banner tone="danger" message="错误提示条：无法连接到站点。" />
            <Banner tone="success" message="成功提示条：已复制解压密码。" />
            <View class="flex-row items-center gap-2 flex-wrap">
              <Button label="信息 Toast" variant="outline" size="sm" icon="info" onPress={() => toast.info("已加入下载队列")} />
              <Button label="成功 Toast" variant="outline" size="sm" icon="circle-check" onPress={() => toast.success("下载完成：城市夜景")} />
              <Button label="错误 Toast" variant="outline" size="sm" icon="circle-alert" onPress={() => toast.error("下载失败：网络错误")} />
              <Button label="打开对话框" variant="outline" size="sm" icon="info" onPress={() => dialogOpen.set(true)} />
            </View>
          </Demo>
          <Demo title="Spinner / Skeleton">
            <View class="flex-row items-center gap-4">
              <Spinner size={18} tone="primary" />
              <Spinner size={24} tone="highlight" />
              <Spinner size={30} tone="danger" />
              <View class="flex-1 gap-2">
                <Skeleton class="h-4 w-[70%]" />
                <Skeleton class="h-4 w-[45%]" />
              </View>
            </View>
          </Demo>
          <Demo title="EmptyState">
            <View style={{ height: 260 }} class="w-full">
              <EmptyState icon="images" title="空画廊" description="安装一个站点插件（.wasm），就能在这里浏览、观看和下载它的图集。">
                <Button label="安装插件…" icon="puzzle" size="sm" />
                <Button label="查看插件规范" variant="outline" size="sm" icon="file-text" />
              </EmptyState>
            </View>
          </Demo>
          <Demo title="ErrorState">
            <ErrorState compact title="加载失败" message="网络请求超时，请检查连接或代理设置后重试。" onRetry={() => toast.info("已重试")} />
          </Demo>
        </View>
      </Scroll>

      <Dialog
        open={dialogOpen()}
        onOpenChange={(open) => dialogOpen.set(open)}
        title="示例对话框"
        description="对话框使用 nsh/base Dialog，28px 大圆角、粗体标题与统一的底部按钮区。"
        widthClass="w-[460px]"
        testID="gallery-dialog"
        footer={
          <>
            <Button label="取消" variant="outline" onPress={() => dialogOpen.set(false)} />
            <Button label="确定" icon="check" onPress={() => dialogOpen.set(false)} />
          </>
        }
      >
        <View class="gap-2.5">
          <Text class="text-sm text-foreground" style={{ lineHeight: 22 }}>
            这是对话框内容区。按 Esc 或点击底部按钮可关闭。
          </Text>
          <View class={cx("flex-row items-center gap-2 px-3.5 py-3 border border-border bg-muted/50", RADIUS.control)}>
            <Text class="text-xs text-muted-foreground">圆角 16px 控件 / 24px 卡片 / 28px 弹层 · 配色全部来自主题令牌</Text>
          </View>
        </View>
      </Dialog>
    </View>
  );
}
