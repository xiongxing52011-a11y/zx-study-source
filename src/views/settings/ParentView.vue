<template>
  <div class="page parent-view">
    <header class="page-head">
      <div>
        <p class="page-eyebrow">PARENT CONTROL</p>
        <h1 class="page-title">家长设置</h1>
        <p class="page-desc">设置家长密码，进入题库管理和题库工具时需要验证</p>
      </div>
    </header>

    <section class="paper-card block">
      <div class="status-line">
        <i :class="hasPin ? 'pi pi-shield text-ok' : 'pi pi-lock-open text-warn'" />
        <span>{{ hasPin ? '当前账号已设置家长密码' : '当前账号未设置家长密码' }}</span>
      </div>

      <div class="form-grid">
        <div class="field">
          <label>{{ hasPin ? '原密码' : '新密码' }}</label>
          <InputText v-model="oldPin" type="password" :maxlength="6" placeholder="4-6 位数字" />
        </div>
        <div v-if="hasPin" class="field">
          <label>新密码（留空则不修改）</label>
          <InputText v-model="newPin" type="password" :maxlength="6" placeholder="4-6 位数字" />
        </div>
        <div class="field">
          <label>确认新密码</label>
          <InputText v-model="confirmPin" type="password" :maxlength="6" placeholder="再次输入" />
        </div>
      </div>

      <div class="actions">
        <Button
          :label="hasPin ? '更新密码' : '设置密码'"
          icon="pi pi-check"
          size="small"
          :loading="saving"
          @click="save"
        />
        <Button v-if="hasPin" label="取消密码" icon="pi pi-lock-open" severity="danger" text size="small" @click="remove" />
      </div>

      <p class="hint">
        <i class="pi pi-info-circle" /> 密码为 4-6 位数字，保存在本机。忘记密码时可删除账号后重建（学习记录会一并删除），请牢记。
      </p>
    </section>

    <section class="paper-card block">
      <h2 class="section-title">关于家长保护</h2>
      <p class="muted small">
        家长密码由 zx-study 原有的账号 PIN 机制提供（SHA-256 加盐存储）。进入账号时需输入；本页用于集中管理。
        题库管理和题库工具属于高级功能，建议设置密码后再让孩子使用。
      </p>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import Button from 'primevue/button'
import InputText from 'primevue/inputtext'
import { useAuthStore } from '@/stores/auth.store'
import { userApi } from '@/api'

const auth = useAuthStore()
const user = computed(() => auth.currentUser)
const hasPin = computed(() => Boolean(user.value?.hasPin))
const oldPin = ref('')
const newPin = ref('')
const confirmPin = ref('')
const saving = ref(false)

function valid(pin: string): boolean {
  return /^\d{4,6}$/.test(pin)
}

function toast(msg: string): void {
  window.alert(msg)
}

async function save(): Promise<void> {
  if (!user.value) return
  if (!hasPin.value) {
    if (!valid(oldPin.value)) return toast('请输入 4-6 位数字密码')
    if (oldPin.value !== confirmPin.value) return toast('两次输入不一致')
  } else {
    if (!valid(oldPin.value)) return toast('请输入正确的原密码')
    const ok = (await userApi.verifyPin(user.value.id, oldPin.value)).valid
    if (!ok) return toast('原密码不正确')
    if (newPin.value) {
      if (!valid(newPin.value)) return toast('新密码需为 4-6 位数字')
      if (newPin.value !== confirmPin.value) return toast('两次输入不一致')
    }
  }
  saving.value = true
  try {
    const pin = hasPin.value && !newPin.value ? oldPin.value : hasPin.value ? newPin.value : oldPin.value
    await auth.update(user.value.id, { pin })
    toast('已保存')
    oldPin.value = ''
    newPin.value = ''
    confirmPin.value = ''
  } finally {
    saving.value = false
  }
}

async function remove(): Promise<void> {
  if (!user.value) return
  if (!valid(oldPin.value)) return toast('请输入正确的原密码')
  const ok = (await userApi.verifyPin(user.value.id, oldPin.value)).valid
  if (!ok) return toast('密码不正确')
  await auth.update(user.value.id, { pin: null })
  toast('已取消密码')
  oldPin.value = ''
}
</script>

<style scoped>
.parent-view { height: 100%; min-height: 0; display: flex; flex-direction: column; }
.block { padding: 20px 24px; margin-bottom: 16px; }
.status-line { display: flex; align-items: center; gap: 8px; font-size: 14px; margin-bottom: 18px; }
.text-ok { color: #2e9e5b; }
.text-warn { color: #e0a800; }
.form-grid { display: flex; flex-direction: column; gap: 12px; max-width: 380px; }
.field { display: flex; flex-direction: column; gap: 4px; }
.field label { font-size: 12px; color: var(--ink-faint); }
.actions { display: flex; gap: 8px; margin-top: 18px; }
.hint { margin-top: 18px; font-size: 11px; color: var(--ink-faint); line-height: 1.6; }
</style>
