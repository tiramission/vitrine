// 访问密码对话框：解锁密码帖；错误时保留对话框与已输入内容并展示原因。
import { effect, signal, Text, untracked, View } from "nsh";
import { errorText } from "../format";
import { closeUnlock, submitUnlock, unlockState } from "../store";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";
import { Field, Input } from "../ui/Input";
import { Icon } from "../ui/Icon";

export function UnlockDialog() {
  const password = signal("");
  let lastKey = "";

  // 每次打开（按站点 + 帖子区分）清空输入。
  effect(() => {
    const st = unlockState();
    const key = st.open ? `${st.pluginId}\n${st.postId}` : "";
    if (key !== lastKey) {
      lastKey = key;
      untracked(() => password.set(""));
    }
  });

  const err = () => unlockState().error;
  const canSubmit = () => password().length > 0 && !unlockState().busy;
  const submit = () => {
    if (!canSubmit()) return;
    void submitUnlock(password());
  };

  return (
    <Dialog
      open={unlockState().open}
      onOpenChange={(open) => {
        if (!open) closeUnlock();
      }}
      title="输入访问密码"
      description={
        unlockState().postTitle
          ? `「${unlockState().postTitle}」需要访问密码才能查看媒体与下载项。`
          : "此图集需要访问密码才能查看媒体与下载项。"
      }
      testID="unlock-dialog"
      footer={
        <>
          <Button label="取消" variant="outline" disabled={unlockState().busy} onPress={() => closeUnlock()} testID="unlock-cancel" />
          <Button
            label={unlockState().busy ? "解锁中…" : "解锁"}
            icon="key-round"
            loading={unlockState().busy}
            disabled={!canSubmit()}
            onPress={submit}
            testID="unlock-submit"
          />
        </>
      }
    >
      <View class="gap-3">
        <Field label="访问密码" error={err() ? errorText(err()!) : null}>
          <Input
            value={password()}
            onChange={(v) => password.set(v)}
            masked
            autoFocus
            returnKeyType="done"
            onSubmit={submit}
            placeholder="输入帖子提供的访问密码"
            accessibilityLabel="访问密码"
            disabled={unlockState().busy}
            invalid={!!err()}
            testID="unlock-input"
          />
        </Field>
        <If when={err()}>
          <View class="flex-row items-start gap-2 px-2.5 py-2 rounded-(--radius) border border-destructive/30 bg-destructive/8">
            <Icon name="circle-alert" size={14} tone="danger" />
            <Text class="flex-1 text-xs text-foreground" style={{ lineHeight: 18 }}>
              {err()?.code === "password-required" && !err()?.message ? "密码不正确，请重新输入。" : errorText(err()!)}
            </Text>
          </View>
        </If>
      </View>
    </Dialog>
  );
}
