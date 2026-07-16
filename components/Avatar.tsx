import { isImageAvatar } from '@/lib/avatars'

interface AvatarProps {
  src?: string | null
  name?: string | null
  className?: string
  textClassName?: string
}

// 统一的头像组件：
// - 图片路径/URL → 用 <img> 渲染（修复此前把上传图片当文字显示的问题）
// - emoji/文字 → 渐变底圆角容器显示首字母或 emoji
export default function Avatar({ src, name, className = '', textClassName = '' }: AvatarProps) {
  const base = 'relative flex shrink-0 items-center justify-center overflow-hidden bg-gradient-to-br from-amber-500 to-amber-700 text-white'

  if (isImageAvatar(src)) {
    return (
      <div className={`${base} ${className}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src as string} alt={name || '头像'} className="h-full w-full object-cover" />
      </div>
    )
  }

  const label = src || (name?.[0]?.toUpperCase() || '🐱')
  return <div className={`${base} ${className} ${textClassName}`}>{label}</div>
}
