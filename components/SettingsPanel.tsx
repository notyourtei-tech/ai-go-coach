'use client'

import { useState } from 'react'
import { useGameStore } from '@/stores/useGameStore'
import { Button } from '@/components/ui/button'
import BoardThemePicker from './go/BoardThemePicker'
import { Volume2, VolumeX, X, Settings, Palette } from 'lucide-react'

export default function SettingsPanel() {
  const [open, setOpen] = useState(false)
  const {
    boardTheme, setBoardTheme,
    soundEnabled, setSoundEnabled,
    soundVolume, setSoundVolume,
  } = useGameStore()

  return (
    <>
      <Button
        variant="ghost"
        size="icon"
        onClick={() => setOpen(true)}
        className="rounded-full transition-all duration-300 hover:bg-accent"
        aria-label="设置"
      >
        <Settings className="h-[18px] w-[18px]" />
      </Button>

      {open && (
        <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center sm:justify-end sm:pr-4 sm:pt-16">
          <div
            className="absolute inset-0 bg-black/50 backdrop-blur-sm"
            onClick={() => setOpen(false)}
          />
          <div className="relative w-full sm:w-[380px] bg-card dark:bg-gray-900 border border-border dark:border-gray-700 rounded-t-2xl sm:rounded-2xl shadow-2xl max-h-[85vh] overflow-y-auto animate-slide-up">
            {/* Header */}
            <div className="flex items-center justify-between px-5 py-4 border-b border-border dark:border-gray-700">
              <h2 className="text-lg font-bold flex items-center gap-2">
                <Settings className="w-5 h-5 text-amber-500" />
                全局设置
              </h2>
              <Button variant="ghost" size="icon" onClick={() => setOpen(false)} className="rounded-full">
                <X className="w-5 h-5" />
              </Button>
            </div>

            <div className="p-5 space-y-6">
              {/* Board Theme */}
              <div>
                <h3 className="text-sm font-semibold mb-3 flex items-center gap-2">
                  <Palette className="w-4 h-4 text-amber-500" />
                  棋盘材质
                </h3>
                <BoardThemePicker />
              </div>

              {/* Sound Settings */}
              <div>
                <h3 className="text-sm font-semibold mb-3 flex items-center gap-2">
                  <Volume2 className="w-4 h-4 text-amber-500" />
                  音效设置
                </h3>
                <div className="space-y-4">
                  {/* Sound Toggle */}
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-muted-foreground">落子音效</span>
                    <button
                      onClick={() => setSoundEnabled(!soundEnabled)}
                      className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                        soundEnabled ? 'bg-amber-500' : 'bg-gray-300 dark:bg-gray-600'
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                          soundEnabled ? 'translate-x-6' : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </div>

                  {/* Volume Slider */}
                  <div className={`space-y-2 transition-opacity ${soundEnabled ? 'opacity-100' : 'opacity-50 pointer-events-none'}`}>
                    <div className="flex items-center justify-between">
                      <span className="text-sm text-muted-foreground">音量大小</span>
                      <span className="text-sm font-mono">{Math.round(soundVolume * 100)}%</span>
                    </div>
                    <div className="flex items-center gap-3">
                      <VolumeX className="w-4 h-4 text-muted-foreground" />
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.01}
                        value={soundVolume}
                        onChange={(e) => setSoundVolume(parseFloat(e.target.value))}
                        className="flex-1 h-2 rounded-full bg-muted appearance-none cursor-pointer accent-amber-500"
                      />
                      <Volume2 className="w-4 h-4 text-muted-foreground" />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
