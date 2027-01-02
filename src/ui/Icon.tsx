// 图标：一套 Lucide SVG（assets/icons/lucide），以 Image + tintColor 按主题 token 着色。
import { Image, token } from "nsh";
import type { ImageStyle } from "nsh";
import { TONE_TOKEN, type Tone } from "./tokens";

import iArchive from "../../assets/icons/lucide/archive.svg";
import iArrowLeft from "../../assets/icons/lucide/arrow-left.svg";
import iArrowRight from "../../assets/icons/lucide/arrow-right.svg";
import iCalendar from "../../assets/icons/lucide/calendar.svg";
import iCheck from "../../assets/icons/lucide/check.svg";
import iChevronDown from "../../assets/icons/lucide/chevron-down.svg";
import iChevronLeft from "../../assets/icons/lucide/chevron-left.svg";
import iChevronRight from "../../assets/icons/lucide/chevron-right.svg";
import iChevronUp from "../../assets/icons/lucide/chevron-up.svg";
import iCircleAlert from "../../assets/icons/lucide/circle-alert.svg";
import iCircleCheck from "../../assets/icons/lucide/circle-check.svg";
import iCircleHelp from "../../assets/icons/lucide/circle-help.svg";
import iCircleX from "../../assets/icons/lucide/circle-x.svg";
import iClipboardPaste from "../../assets/icons/lucide/clipboard-paste.svg";
import iClock from "../../assets/icons/lucide/clock.svg";
import iCode from "../../assets/icons/lucide/code.svg";
import iCopy from "../../assets/icons/lucide/copy.svg";
import iCpu from "../../assets/icons/lucide/cpu.svg";
import iDownload from "../../assets/icons/lucide/download.svg";
import iEllipsis from "../../assets/icons/lucide/ellipsis.svg";
import iEllipsisVertical from "../../assets/icons/lucide/ellipsis-vertical.svg";
import iExternalLink from "../../assets/icons/lucide/external-link.svg";
import iEye from "../../assets/icons/lucide/eye.svg";
import iEyeOff from "../../assets/icons/lucide/eye-off.svg";
import iFileText from "../../assets/icons/lucide/file-text.svg";
import iFilm from "../../assets/icons/lucide/film.svg";
import iFolder from "../../assets/icons/lucide/folder.svg";
import iFolderOpen from "../../assets/icons/lucide/folder-open.svg";
import iGlobe from "../../assets/icons/lucide/globe.svg";
import iHardDrive from "../../assets/icons/lucide/hard-drive.svg";
import iImage from "../../assets/icons/lucide/image.svg";
import iImages from "../../assets/icons/lucide/images.svg";
import iInfo from "../../assets/icons/lucide/info.svg";
import iKeyRound from "../../assets/icons/lucide/key-round.svg";
import iLink from "../../assets/icons/lucide/link.svg";
import iLoaderCircle from "../../assets/icons/lucide/loader-circle.svg";
import iLock from "../../assets/icons/lucide/lock.svg";
import iMaximize from "../../assets/icons/lucide/maximize.svg";
import iMinimize from "../../assets/icons/lucide/minimize.svg";
import iMenu from "../../assets/icons/lucide/menu.svg";
import iMinus from "../../assets/icons/lucide/minus.svg";
import iMonitor from "../../assets/icons/lucide/monitor.svg";
import iMoon from "../../assets/icons/lucide/moon.svg";
import iOctagonAlert from "../../assets/icons/lucide/octagon-alert.svg";
import iPackage from "../../assets/icons/lucide/package.svg";
import iPalette from "../../assets/icons/lucide/palette.svg";
import iPause from "../../assets/icons/lucide/pause.svg";
import iPower from "../../assets/icons/lucide/power.svg";
import iPlay from "../../assets/icons/lucide/play.svg";
import iPlus from "../../assets/icons/lucide/plus.svg";
import iPuzzle from "../../assets/icons/lucide/puzzle.svg";
import iRefreshCw from "../../assets/icons/lucide/refresh-cw.svg";
import iRotateCcw from "../../assets/icons/lucide/rotate-ccw.svg";
import iSave from "../../assets/icons/lucide/save.svg";
import iScan from "../../assets/icons/lucide/scan.svg";
import iSearch from "../../assets/icons/lucide/search.svg";
import iSettings from "../../assets/icons/lucide/settings.svg";
import iShield from "../../assets/icons/lucide/shield.svg";
import iShieldCheck from "../../assets/icons/lucide/shield-check.svg";
import iSlidersHorizontal from "../../assets/icons/lucide/sliders-horizontal.svg";
import iSquare from "../../assets/icons/lucide/square.svg";
import iSun from "../../assets/icons/lucide/sun.svg";
import iTag from "../../assets/icons/lucide/tag.svg";
import iTrash2 from "../../assets/icons/lucide/trash-2.svg";
import iTriangleAlert from "../../assets/icons/lucide/triangle-alert.svg";
import iUndo2 from "../../assets/icons/lucide/undo-2.svg";
import iVolume2 from "../../assets/icons/lucide/volume-2.svg";
import iVolumeX from "../../assets/icons/lucide/volume-x.svg";
import iX from "../../assets/icons/lucide/x.svg";
import iZoomIn from "../../assets/icons/lucide/zoom-in.svg";
import iZoomOut from "../../assets/icons/lucide/zoom-out.svg";

export const ICONS = {
  archive: iArchive,
  "arrow-left": iArrowLeft,
  "arrow-right": iArrowRight,
  calendar: iCalendar,
  check: iCheck,
  "chevron-down": iChevronDown,
  "chevron-left": iChevronLeft,
  "chevron-right": iChevronRight,
  "chevron-up": iChevronUp,
  "circle-alert": iCircleAlert,
  "circle-check": iCircleCheck,
  "circle-help": iCircleHelp,
  "circle-x": iCircleX,
  "clipboard-paste": iClipboardPaste,
  clock: iClock,
  code: iCode,
  copy: iCopy,
  cpu: iCpu,
  download: iDownload,
  ellipsis: iEllipsis,
  "ellipsis-vertical": iEllipsisVertical,
  "external-link": iExternalLink,
  eye: iEye,
  "eye-off": iEyeOff,
  "file-text": iFileText,
  film: iFilm,
  folder: iFolder,
  "folder-open": iFolderOpen,
  globe: iGlobe,
  "hard-drive": iHardDrive,
  image: iImage,
  images: iImages,
  info: iInfo,
  "key-round": iKeyRound,
  link: iLink,
  "loader-circle": iLoaderCircle,
  lock: iLock,
  maximize: iMaximize,
  minimize: iMinimize,
  menu: iMenu,
  minus: iMinus,
  monitor: iMonitor,
  moon: iMoon,
  "octagon-alert": iOctagonAlert,
  package: iPackage,
  palette: iPalette,
  pause: iPause,
  power: iPower,
  play: iPlay,
  plus: iPlus,
  puzzle: iPuzzle,
  "refresh-cw": iRefreshCw,
  "rotate-ccw": iRotateCcw,
  save: iSave,
  scan: iScan,
  search: iSearch,
  settings: iSettings,
  shield: iShield,
  "shield-check": iShieldCheck,
  "sliders-horizontal": iSlidersHorizontal,
  square: iSquare,
  sun: iSun,
  tag: iTag,
  "trash-2": iTrash2,
  "triangle-alert": iTriangleAlert,
  "undo-2": iUndo2,
  "volume-2": iVolume2,
  "volume-x": iVolumeX,
  x: iX,
  "zoom-in": iZoomIn,
  "zoom-out": iZoomOut,
} as const;

export type IconName = keyof typeof ICONS;

/** 应用图标（data 资源），用于侧栏品牌位。 */
import appIcon from "../../assets/icon.svg";

export function AppIcon(props: { size?: number }) {
  return (
    <Image
      src={appIcon}
      fadeDuration={0}
      style={{ width: props.size ?? 28, height: props.size ?? 28, flexShrink: 0 }}
    />
  );
}

export function Icon(props: {
  name: IconName;
  size?: number;
  tone?: Tone;
  color?: string;
  class?: string;
  style?: ImageStyle;
  testID?: string;
}) {
  return (
    <Image
      src={ICONS[props.name]}
      testID={props.testID}
      class={props.class}
      fadeDuration={0}
      style={{
        width: props.size ?? 16,
        height: props.size ?? 16,
        tintColor: props.color ?? token(TONE_TOKEN[props.tone ?? "muted"]),
        flexShrink: 0,
        ...(props.style ?? {}),
      }}
    />
  );
}
