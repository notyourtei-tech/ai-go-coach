// 预设头像（初始头像）。用户可在个人资料页直接点选，或上传自己的图片。
// 这里用一组广泛支持的 emoji 作为初始头像，零存储成本、零隐私风险。
export const PRESET_AVATARS: string[] = [
  '🐱', '🐶', '🐼', '🐯', '🦁', '🐸',
  '🐵', '🦊', '🐧', '🐢', '🍀', '🌟',
  '🀄', '🎋',
]

// 判断 avatar 是否为图片路径/URL（需以 <img> 渲染），还是 emoji/文字（直接显示）。
export function isImageAvatar(src: string | null | undefined): boolean {
  if (!src) return false
  return src.startsWith('/') || /^https?:\/\//i.test(src)
}
