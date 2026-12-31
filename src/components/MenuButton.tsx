// 紧凑布局顶栏的菜单按钮：打开左侧站点 / 导航抽屉。桌面常驻侧栏时不渲染。
import { IconButton } from "../ui/Button";
import { openDrawer } from "../store";
import { isCompact, isTouch } from "../ui/responsive";

export function MenuButton(props?: { testID?: string }) {
  return (
    <If when={isCompact()}>
      <IconButton
        icon="menu"
        label="打开导航"
        size={isTouch() ? "lg" : "md"}
        onPress={() => openDrawer()}
        testID={props?.testID ?? "menu-button"}
      />
    </If>
  );
}
