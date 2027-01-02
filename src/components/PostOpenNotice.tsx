// 打开图集时的轻量反馈：加载浮层与失败 / 无媒体提示框。
// 原型没有独立详情页，点击卡片直接进入查看器；这里只兜底加载与失败状态。
import { Text, View } from "nsh";
import { errorText } from "../format";
import { closePostOpen, postOpenState, retryPostOpen } from "../store";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";
import { Spinner } from "../ui/Feedback";
import { Icon } from "../ui/Icon";

export function PostOpenNotice() {
  const st = () => postOpenState();
  const isEmpty = () => st().error?.code === "empty-media";
  const title = () => (isEmpty() ? "没有可展示的媒体" : "详情加载失败");
  const description = () => {
    const s = st();
    if (!s.postTitle) return null;
    return isEmpty() ? `「${s.postTitle}」没有可展示的媒体。` : `「${s.postTitle}」未能加载。`;
  };
  return (
    <>
      <If when={st().status === "loading"}>
        <View
          class="absolute inset-0 z-30 items-center justify-center bg-background/75"
          testID="post-open-loading"
        >
          <View
            class="flex-row items-center gap-2.5 px-4 py-3 border border-border bg-popover shadow-sm"
            style={{ borderRadius: 12 }}
          >
            <Spinner size={18} tone="primary" />
            <Text class="text-[13px] font-medium text-popover-foreground">正在打开图集…</Text>
          </View>
        </View>
      </If>
      <Dialog
        open={st().status === "error"}
        onOpenChange={(open) => {
          if (!open) closePostOpen();
        }}
        title={title()}
        description={description()}
        testID="post-open-dialog"
        footer={
          <>
            <If when={!isEmpty()}>
              <Button label="重试" icon="rotate-ccw" onPress={() => retryPostOpen()} testID="post-open-retry" />
            </If>
            <Button
              label="返回列表"
              variant={isEmpty() ? "primary" : "outline"}
              onPress={() => closePostOpen()}
              testID="post-open-close"
            />
          </>
        }
      >
        <View class="flex-row items-start gap-2.5 py-1">
          <Icon name={isEmpty() ? "images" : "circle-alert"} size={16} tone={isEmpty() ? "muted" : "danger"} />
          <View class="flex-1" selectable>
            <Text class="text-[13px] text-foreground" style={{ lineHeight: 20 }}>
              {st().error ? errorText(st().error!) : "未知错误"}
            </Text>
          </View>
        </View>
      </Dialog>
    </>
  );
}
