import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { ResetPasswordForm } from './ResetPasswordForm'
import { useAuth } from '../../contexts/AuthContext'

// Mock useAuth hook
vi.mock('../../contexts/AuthContext', () => ({
  useAuth: vi.fn(),
}))

// Mock useLanguage hook  
vi.mock('../../contexts/LanguageContext', () => ({
  useLanguage: () => ({
    t: {
      resetPassword: 'Ustaw nowe hasło',
      newPassword: 'Nowe hasło',
      confirmPassword: 'Potwierdź nowe hasło',
      changePassword: 'Zmień hasło',
      passwordUpdated: 'Hasło zostało zmienione',
      passwordError: 'Błąd podczas zmiany hasła',
      passwordsDoNotMatch: 'Hasła nie pasują do siebie',
      passwordTooShort: 'Hasło musi mieć co najmniej 8 znaków',
      showPassword: 'Pokaż hasło',
      hidePassword: 'Ukryj hasło',
      changing: 'Zmienianie...',
      backToLogin: 'Powrót do logowania',
      invalidToken: 'Nieprawidłowy token resetowania hasła',
      passwordsNotIdentical: 'Hasła nie są identyczne',
      passwordMinLength: 'Hasło musi mieć co najmniej 6 znaków',
      passwordResetSuccess: 'Hasło zostało zmienione pomyślnie! Możesz się teraz zalogować.',
      unexpectedError: 'Wystąpił nieoczekiwany błąd'
    }
  })
}))

const mockVerifyOtp = vi.fn()
vi.mock('../../lib/supabase', () => ({
  supabase: { auth: { verifyOtp: (...args: unknown[]) => mockVerifyOtp(...args) } },
}))

// Mock window.location
const mockLocation = {
  search: '',
  href: '',
  origin: 'http://localhost:3000',
}

Object.defineProperty(window, 'location', {
  value: mockLocation,
  writable: true,
})

describe('ResetPasswordForm', () => {
  const mockUpdatePassword = vi.fn()
  
  beforeEach(() => {
    vi.clearAllMocks()
    
    // Mock useAuth return value
    ;(useAuth as any).mockReturnValue({
      updatePassword: mockUpdatePassword,
      session: { user: { id: 'u1' } },
      loading: false,
    })
    
    // Reset location mock
    mockLocation.search = ''
  })

  it('shows error when recovery link gave no session (expired/used link)', () => {
    ;(useAuth as any).mockReturnValue({ updatePassword: mockUpdatePassword, session: null, loading: false })
    render(<ResetPasswordForm />)

    expect(screen.getByText(/Nieprawidłowy lub wygasły link/)).toBeInTheDocument()
    expect(screen.getByText('Powrót do logowania')).toBeInTheDocument()
  })

  it('shows form when recovery link created a session', () => {
    
    render(<ResetPasswordForm />)

    expect(screen.getByLabelText('Nowe hasło')).toBeInTheDocument()
    expect(screen.getByLabelText('Potwierdź nowe hasło')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Zmień hasło' })).toBeInTheDocument()
  })

  it('shows validation error when passwords do not match', async () => {
    
    render(<ResetPasswordForm />)

    fireEvent.change(screen.getByLabelText('Nowe hasło'), {
      target: { value: 'password123' },
    })
    fireEvent.change(screen.getByLabelText('Potwierdź nowe hasło'), {
      target: { value: 'different123' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Zmień hasło' }))

    await waitFor(() => {
      expect(screen.getByText('Hasła nie są identyczne')).toBeInTheDocument()
    })
    
    expect(mockUpdatePassword).not.toHaveBeenCalled()
  })

  it('shows validation error for short password', async () => {
    
    render(<ResetPasswordForm />)

    fireEvent.change(screen.getByLabelText('Nowe hasło'), {
      target: { value: '123' },
    })
    fireEvent.change(screen.getByLabelText('Potwierdź nowe hasło'), {
      target: { value: '123' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Zmień hasło' }))

    await waitFor(() => {
      expect(screen.getByText('Hasło musi mieć co najmniej 6 znaków')).toBeInTheDocument()
    })
    
    expect(mockUpdatePassword).not.toHaveBeenCalled()
  })

  it('successfully updates password', async () => {
    mockUpdatePassword.mockResolvedValue({ error: null })
    
    render(<ResetPasswordForm />)

    fireEvent.change(screen.getByLabelText('Nowe hasło'), {
      target: { value: 'newpassword123' },
    })
    fireEvent.change(screen.getByLabelText('Potwierdź nowe hasło'), {
      target: { value: 'newpassword123' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Zmień hasło' }))

    await waitFor(() => {
      expect(screen.getByText(/Hasło zostało zmienione pomyślnie/)).toBeInTheDocument()
    })
    
    expect(mockUpdatePassword).toHaveBeenCalledWith('newpassword123')
  })

  it('shows error from updatePassword', async () => {
    const errorMessage = 'Session expired'
    mockUpdatePassword.mockResolvedValue({ error: { message: errorMessage } })
    
    render(<ResetPasswordForm />)

    fireEvent.change(screen.getByLabelText('Nowe hasło'), {
      target: { value: 'newpassword123' },
    })
    fireEvent.change(screen.getByLabelText('Potwierdź nowe hasło'), {
      target: { value: 'newpassword123' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Zmień hasło' }))

    await waitFor(() => {
      expect(screen.getByText(errorMessage)).toBeInTheDocument()
    })
    
    expect(mockUpdatePassword).toHaveBeenCalledWith('newpassword123')
  })

  it('toggles password visibility', () => {
    
    render(<ResetPasswordForm />)

    const passwordInput = screen.getByLabelText('Nowe hasło')
    const toggleButtons = screen.getAllByRole('button', { name: '' })
    const toggleButton = toggleButtons.find(btn => btn.querySelector('svg'))

    expect(passwordInput).toHaveAttribute('type', 'password')
    
    if (toggleButton) {
      fireEvent.click(toggleButton)
      expect(passwordInput).toHaveAttribute('type', 'text')
      
      fireEvent.click(toggleButton)
      expect(passwordInput).toHaveAttribute('type', 'password')
    }
  })

  it('shows loading state during password update', async () => {
    mockUpdatePassword.mockImplementation(() => new Promise(resolve => setTimeout(() => resolve({ error: null }), 100)))
    
    render(<ResetPasswordForm />)

    fireEvent.change(screen.getByLabelText('Nowe hasło'), {
      target: { value: 'newpassword123' },
    })
    fireEvent.change(screen.getByLabelText('Potwierdź nowe hasło'), {
      target: { value: 'newpassword123' },
    })
    
    const submitButton = screen.getByRole('button', { name: 'Zmień hasło' })
    fireEvent.click(submitButton)

    await waitFor(() => {
      expect(screen.getByText('Zmienianie...')).toBeInTheDocument()
    })
    expect(submitButton).toBeDisabled()

    await waitFor(() => {
      expect(screen.getByText(/Hasło zostało zmienione pomyślnie/)).toBeInTheDocument()
    })
  })

  describe('token_hash link (survives Teams/Outlook link previews)', () => {
    beforeEach(() => {
      mockLocation.search = '?token_hash=abc123&type=recovery'
      ;(useAuth as any).mockReturnValue({ updatePassword: mockUpdatePassword, session: null, loading: false })
    })

    const submit = (pwd: string) => {
      fireEvent.change(screen.getByLabelText('Nowe hasło'), { target: { value: pwd } })
      fireEvent.change(screen.getByLabelText('Potwierdź nowe hasło'), { target: { value: pwd } })
      fireEvent.click(screen.getByRole('button', { name: 'Zmień hasło' }))
    }

    it('shows the form without verifying the token on load', () => {
      render(<ResetPasswordForm />)
      expect(screen.getByLabelText('Nowe hasło')).toBeInTheDocument()
      expect(mockVerifyOtp).not.toHaveBeenCalled()
    })

    it('verifies the token on submit, then sets the password', async () => {
      mockVerifyOtp.mockResolvedValue({ error: null })
      mockUpdatePassword.mockResolvedValue({ error: null })
      render(<ResetPasswordForm />)
      submit('newpassword123')

      await waitFor(() => expect(mockUpdatePassword).toHaveBeenCalledWith('newpassword123'))
      expect(mockVerifyOtp).toHaveBeenCalledWith({ token_hash: 'abc123', type: 'recovery' })
    })

    it('shows invalid-link error and does not set password when token is used/expired', async () => {
      mockVerifyOtp.mockResolvedValue({ error: { message: 'Token has expired or is invalid' } })
      render(<ResetPasswordForm />)
      submit('newpassword123')

      await waitFor(() => expect(screen.getByText(/Nieprawidłowy lub wygasły link/)).toBeInTheDocument())
      expect(mockUpdatePassword).not.toHaveBeenCalled()
    })
  })
})
