// 通知设置页（骨架，待实现）：免打扰开关、静音时段开关与起止时间，写入本地存储 notify_prefs。
// 对外契约见 instruction.md「通知设置页」一节。
Page({
  data: {
    dnd: false,
    quietEnabled: false,
    quietStart: '22:00',
    quietEnd: '08:00'
  },

  onLoad() {},

  onToggleDnd() {},

  onToggleQuiet() {},

  onTimeChange(e) {}
});
