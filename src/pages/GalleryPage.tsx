// 界面组件总览：展示 src/ui 控件层的全部变体与状态，供设计评审与回归检查。
import type { JSX } from "nsh";
import { Scroll, signal, Text, View } from "nsh";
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
import { isCompact, safeBottom } from "../ui/responsive";

function Demo(props: { title: string; children?: JSX.Element }) {
  return (
    <View class="gap-2">
      <Text class="text-xs font-semibold text-muted-foreground">{props.title}</Text>
      <Surface class="p-4 gap-3">{props.children}</Surface>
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
      <PageTop title="界面组件总览" subtitle="src/ui 控件层的全部变体、尺寸与状态（设计评审 / 回归用）。">
        <Button label="返回设置" variant="outline" size="sm" icon="arrow-left" onPress={() => navigate({ name: "settings" })} testID="gallery-back" />
      </PageTop>
      <Scroll class="flex-1" contentClass="items-center" testID="gallery-scroll">
        <View
          class={isCompact() ? "w-full max-w-4xl px-4 pt-4 gap-5" : "w-full max-w-4xl px-7 py-6 gap-5"}
          style={isCompact() ? { paddingBottom: 24 + safeBottom() } : undefined}
        >
          <Demo title="Button · 变体（md）">
            <View class="flex-row items-center gap-2 flex-wrap">
              <Button label="主要" variant="primary" />
              <Button label="次要" variant="secondary" />
              <Button label="描边" variant="outline" />
              <Button label="幽灵" variant="ghost" />
              <Button label="黄铜" variant="brass" icon="archive" />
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
              <IconButton icon="download" label="选中态" variant="ghost" selected />
              <IconButton icon="play" label="禁用" disabled />
            </View>
          </Demo>
          <Demo title="Input / Field / SearchInput">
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
                <Text class="text-sm text-foreground">{switchVal() ? "已开启" : "已关闭"}</Text>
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
          <Demo title="Slider / Progress">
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
              <Badge tone="brass" icon="archive" label="黄铜" />
              <Badge tone="success" icon="circle-check" label="成功" />
              <Badge tone="warning" icon="lock" label="提醒" />
              <Badge tone="danger" icon="circle-alert" label="错误" />
              <View class="px-3 py-2 bg-scrim rounded-(--radius)">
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
              <Spinner size={18} />
              <Spinner size={24} tone="brass" />
              <Spinner size={30} tone="danger" />
              <View class="flex-1 gap-2">
                <Skeleton class="h-4 w-[70%]" />
                <Skeleton class="h-4 w-[45%]" />
              </View>
            </View>
          </Demo>
          <Demo title="EmptyState">
            <View style={{ height: 240 }} class="w-full">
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
        description="对话框使用 nsh/base Dialog，统一标题、说明与底部按钮区。"
        widthClass="w-[460px]"
        testID="gallery-dialog"
        footer={
          <>
            <Button label="取消" variant="outline" onPress={() => dialogOpen.set(false)} />
            <Button label="确定" icon="check" onPress={() => dialogOpen.set(false)} />
          </>
        }
      >
        <View class="gap-2">
          <Text class="text-sm text-foreground" style={{ lineHeight: 21 }}>
            这是对话框内容区。按 Esc 或点击底部按钮可关闭。
          </Text>
          <View class="flex-row items-center gap-2 px-3 py-2.5 rounded-(--radius) border border-border bg-muted/50">
            <Text class="text-xs text-muted-foreground">圆角 10px · 描边 1px · 底色为 muted 50%</Text>
          </View>
        </View>
      </Dialog>
    </View>
  );
}
