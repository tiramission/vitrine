// 浏览筛选（Prism）：来源胶囊 + 分类 / 标签胶囊。内联在浏览页，也复用于紧凑布局的筛选底部弹层。
import { signal, Text, View } from "nsh";
import {
  activeSiteId,
  browseSessions,
  categoryStates,
  enabledSites,
  ensureCategories,
  selectCategory,
  selectSite,
  type CategoryState,
} from "../store";
import type { Category } from "../types";
import { errorText } from "../format";
import { Button } from "../ui/Button";
import { Icon } from "../ui/Icon";
import { Skeleton } from "../ui/Feedback";
import { cx, FOCUS_RING, RADIUS } from "../ui/tokens";
import { motionClass } from "../ui/motion";
import { isTouch, pick } from "../ui/responsive";

function FilterPill(props: {
  label: string;
  count?: number | null;
  selected: boolean;
  icon?: "images" | "tag" | "folder" | "sliders-horizontal";
  onPress: () => void;
  testID?: string;
}) {
  return (
    <View
      class={cx(
        "flex-row items-center gap-1.5 px-3.5 border",
        pick("h-9", "h-11"),
        RADIUS.pill,
        FOCUS_RING,
        motionClass("instant", "colors"),
        props.selected
          ? "bg-primary border-transparent shadow-sm"
          : "bg-card border-border hover:bg-accent active:bg-accent",
      )}
      role="button"
      focusable
      accessibilityLabel={props.label}
      accessibilityState={{ selected: props.selected }}
      testID={props.testID}
      onPress={() => props.onPress()}
    >
      <If when={props.icon}>
        <Icon name={props.icon as "images"} size={isTouch() ? 15 : 13} tone={props.selected ? "primaryFg" : "muted"} />
      </If>
      <Text
        class={cx(
          "font-semibold",
          pick("text-xs", "text-[14px]"),
          props.selected ? "text-primary-foreground" : "text-foreground",
        )}
        style={{ numberOfLines: 1 }}
      >
        {props.label}
      </Text>
      <If when={props.count != null}>
        <Text
          class={cx(
            "font-medium",
            pick("text-[11px]", "text-xs"),
            props.selected ? "text-primary-foreground/80" : "text-muted-foreground",
          )}
        >
          {props.count ?? 0}
        </Text>
      </If>
    </View>
  );
}

export function SitePills(props?: { showTestIds?: boolean; onPicked?: () => void }) {
  const sites = enabledSites;
  return (
    <View class="flex-row items-center gap-2 flex-wrap">
      <Each of={sites()} key={(s) => s.id}>
        {(s) => (
          <FilterPill
            label={s().name}
            icon="images"
            selected={activeSiteId() === s().id}
            onPress={() => {
              selectSite(s().id);
              props?.onPicked?.();
            }}
            testID={props?.showTestIds === false ? undefined : `site-${s().id}`}
          />
        )}
      </Each>
    </View>
  );
}

/** 分类与标签胶囊组。section 只作为分组标题，不渲染为可点条目。 */
export function CategoryPills(props: { showTestIds?: boolean; onPicked?: () => void }) {
  const id = () => activeSiteId() ?? "";
  const state = (): CategoryState => categoryStates()[id()] ?? { status: "idle", items: [], error: null };
  const items = () => state().items;
  const leaves = () => items().filter((c) => c.kind !== "section");
  const sections = () => items().filter((c) => c.kind === "section");
  const topLeaves = () => leaves().filter((c) => !c.parent);
  const leavesOf = (sectionId: string) => leaves().filter((c) => c.parent === sectionId);
  const selectedId = () => browseSessions()[id()]?.category?.id ?? null;
  const tagsExpanded = signal(false);
  const previewTagCount = () => (isTouch() ? 5 : 8);
  const visibleTags = () => {
    const list = topLeaves();
    const limit = previewTagCount();
    if (tagsExpanded() || list.length <= limit) return list;
    const shown = list.slice(0, limit);
    const sel = selectedId();
    // 收起时也始终保留当前选中的标签，避免用户看不到正在生效的筛选条件。
    if (sel) {
      const selected = list.find((c) => c.id === sel);
      if (selected && !shown.some((c) => c.id === selected.id)) shown.push(selected);
    }
    return shown;
  };
  const hiddenTagCount = () => Math.max(0, topLeaves().length - visibleTags().length);
  const tid = (suffix: string) => (props.showTestIds === false ? undefined : `${suffix}`);
  const pickCat = (item: Category | null) => {
    selectCategory(id(), item);
    props.onPicked?.();
  };

  return (
    <View class="gap-3">
      <View class="flex-row items-center gap-2 flex-wrap">
        <FilterPill
          label="全部"
          selected={selectedId() === null}
          onPress={() => pickCat(null)}
          testID={tid(`cat-${id()}-__all__`)}
        />
        {() => {
          const st = state();
          if (st.status === "loading" && st.items.length === 0) {
            return (
              <View class="flex-row items-center gap-2">
                <Skeleton class="h-9 w-20 rounded-full" />
                <Skeleton class="h-9 w-24 rounded-full" />
                <Skeleton class="h-9 w-16 rounded-full" />
              </View>
            );
          }
          if (st.status === "error" && st.items.length === 0) {
            return (
              <View class="flex-row items-center gap-2">
                <Text class={cx("text-destructive", pick("text-xs", "text-[13px]"))} style={{ numberOfLines: 1 }}>
                  {`分类加载失败：${st.error ? errorText(st.error) : "未知错误"}`}
                </Text>
                <Button label="重试" size="sm" variant="outline" onPress={() => void ensureCategories(id(), true)} />
              </View>
            );
          }
          return null;
        }}
      </View>

      {() => {
        const secs = sections();
        const tops = topLeaves();
        if (secs.length === 0 && tops.length === 0) return null;
        return (
          <View class="gap-3">
            <Each of={secs} key={(s) => s.id}>
              {(sec) => (
                <View class="gap-1.5">
                  <Text class="text-[11px] font-bold text-muted-foreground" style={{ letterSpacing: 0.4 }}>
                    {sec().name}
                  </Text>
                  <View class="flex-row items-center gap-2 flex-wrap">
                    <Each of={leavesOf(sec().id)} key={(c) => c.id}>
                      {(leaf) => (
                        <FilterPill
                          label={leaf().name}
                          count={leaf().count}
                          icon="folder"
                          selected={selectedId() === leaf().id}
                          onPress={() => pickCat(leaf())}
                          testID={tid(`cat-${id()}-${leaf().id}`)}
                        />
                      )}
                    </Each>
                  </View>
                </View>
              )}
            </Each>
            <If when={tops.length > 0}>
              <View class="gap-1.5">
                <View class="flex-row items-center justify-between">
                  <Text class="text-[11px] font-bold text-muted-foreground" style={{ letterSpacing: 0.4 }}>标签</Text>
                  <Text class="text-[11px] text-muted-foreground">{`${tops.length} 个`}</Text>
                </View>
                <View class="flex-row items-center gap-2 flex-wrap">
                  <Each of={visibleTags()} key={(c) => c.id}>
                    {(leaf) => (
                      <FilterPill
                        label={leaf().name}
                        count={leaf().count}
                        icon="tag"
                        selected={selectedId() === leaf().id}
                        onPress={() => pickCat(leaf())}
                        testID={tid(`cat-${id()}-${leaf().id}`)}
                      />
                    )}
                  </Each>
                  <If when={tops.length > previewTagCount()}>
                    <View
                      class={cx(
                        "flex-row items-center gap-1.5 px-3.5 border border-dashed border-border bg-transparent",
                        pick("h-9", "h-11"),
                        RADIUS.pill,
                        FOCUS_RING,
                        motionClass("instant", "colors"),
                        "hover:bg-accent active:bg-accent",
                      )}
                      role="button"
                      focusable
                      accessibilityLabel={tagsExpanded() ? "收起标签列表" : `展开其余 ${hiddenTagCount()} 个标签`}
                      accessibilityState={{ expanded: tagsExpanded() }}
                      testID={tid(`tags-toggle-${id()}`)}
                      onPress={() => tagsExpanded.set(!tagsExpanded())}
                    >
                      <Text class={cx("font-semibold text-muted-foreground", pick("text-xs", "text-[13px]"))}>
                        {tagsExpanded() ? "收起标签" : `展开其余 ${hiddenTagCount()} 个`}
                      </Text>
                      <Icon name={tagsExpanded() ? "chevron-up" : "chevron-down"} size={isTouch() ? 16 : 13} tone="muted" />
                    </View>
                  </If>
                </View>
              </View>
            </If>
          </View>
        );
      }}
    </View>
  );
}
