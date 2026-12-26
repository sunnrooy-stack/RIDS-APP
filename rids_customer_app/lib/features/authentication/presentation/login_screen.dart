import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../../core/constants/app_strings.dart';
import '../../../core/theme/rids_theme.dart';
import '../../../shared/services/app_providers.dart';
import '../../../shared/widgets/rids_logo.dart';

class LoginScreen extends ConsumerStatefulWidget {
  const LoginScreen({super.key});

  @override
  ConsumerState<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends ConsumerState<LoginScreen> {
  final _phoneController = TextEditingController();
  final _otpController = TextEditingController();
  final _formKey = GlobalKey<FormState>();

  bool _otpSent = false;
  int _resendSeconds = 0;
  Timer? _timer;

  @override
  void dispose() {
    _timer?.cancel();
    _phoneController.dispose();
    _otpController.dispose();
    super.dispose();
  }

  void _startTimer([int seconds = 30]) {
    _timer?.cancel();
    setState(() => _resendSeconds = seconds);
    _timer = Timer.periodic(const Duration(seconds: 1), (t) {
      if (!mounted) {
        t.cancel();
        return;
      }
      if (_resendSeconds <= 1) {
        t.cancel();
        setState(() => _resendSeconds = 0);
      } else {
        setState(() => _resendSeconds--);
      }
    });
  }

  Future<void> _sendOtp() async {
    if (!_formKey.currentState!.validate()) return;
    final phone = '+91${_phoneController.text.trim()}';
    final ok = await ref.read(authStateProvider.notifier).sendOtp(phone);
    if (ok && mounted) {
      final authState = ref.read(authStateProvider);
      final hint = authState.sandboxOtpHint;
      if (hint != null && hint.length == 6) {
        _otpController.text = hint;
      } else {
        _otpController.clear();
      }
      setState(() => _otpSent = true);
      _startTimer(authState.resendAfterSeconds);
    }
  }

  Future<void> _verifyOtp() async {
    final otp = _otpController.text.trim();
    if (otp.length != 6) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Please enter the 6-digit OTP')),
      );
      return;
    }
    final ok = await ref.read(authStateProvider.notifier).verifyOtp(otp);
    if (!ok || !mounted) return;
    final status = ref.read(authStateProvider).status;
    if (status == AuthStatus.needsRegistration) {
      context.go('/register');
    } else if (status == AuthStatus.authenticated) {
      context.go('/home');
    }
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authStateProvider);
    final lang = ref.watch(languageProvider);

    return Scaffold(
      backgroundColor: RidsColors.pureBlack,
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(24),
          child: Form(
            key: _formKey,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const SizedBox(height: 12),
                const RidsWordmark(fontSize: 22),
                const SizedBox(height: 36),
                Text(
                  _otpSent ? 'Verify OTP' : 'Sign in to RIDS',
                  style: const TextStyle(
                    color: RidsColors.white,
                    fontSize: 28,
                    fontWeight: FontWeight.w800,
                  ),
                ),
                const SizedBox(height: 8),
                Text(
                  _otpSent
                      ? auth.otpProvider == 'openwa'
                          ? 'Enter the 6-digit code sent on WhatsApp to +91 ${_phoneController.text.trim()}'
                          : 'Enter the 6-digit code sent to +91 ${_phoneController.text.trim()}'
                      : 'Enter your Indian mobile number to continue',
                  style: const TextStyle(color: RidsColors.silver, fontSize: 14),
                ),
                const SizedBox(height: 28),
                if (!_otpSent) ...[
                  TextFormField(
                    controller: _phoneController,
                    keyboardType: TextInputType.phone,
                    maxLength: 10,
                    inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                    style: const TextStyle(
                      color: RidsColors.white,
                      fontSize: 18,
                      fontWeight: FontWeight.w600,
                      letterSpacing: 1.5,
                    ),
                    decoration: InputDecoration(
                      counterText: '',
                      labelText: 'Mobile Number',
                      hintText: '9876543210',
                      prefixIcon: Container(
                        padding: const EdgeInsets.symmetric(horizontal: 14),
                        alignment: Alignment.center,
                        width: 72,
                        child: const Text(
                          '🇮🇳 +91',
                          style: TextStyle(
                            color: RidsColors.white,
                            fontWeight: FontWeight.w700,
                            fontSize: 15,
                          ),
                        ),
                      ),
                    ),
                    validator: (val) {
                      final v = val?.trim() ?? '';
                      if (!RegExp(r'^[6-9]\d{9}$').hasMatch(v)) {
                        return 'Enter a valid 10-digit Indian mobile number';
                      }
                      return null;
                    },
                  ),
                  const SizedBox(height: 24),
                  RidsPrimaryButton(
                    label: RidsStrings.t(lang, 'sendOtp'),
                    isLoading: auth.isLoading,
                    onPressed: _sendOtp,
                  ),
                ] else ...[
                  TextField(
                    controller: _otpController,
                    keyboardType: TextInputType.number,
                    maxLength: 6,
                    autofillHints: const [AutofillHints.oneTimeCode],
                    inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                    textAlign: TextAlign.center,
                    style: const TextStyle(
                      color: RidsColors.white,
                      fontSize: 26,
                      fontWeight: FontWeight.w800,
                      letterSpacing: 10,
                    ),
                    decoration: const InputDecoration(
                      counterText: '',
                      hintText: '••••••',
                    ),
                  ),
                  if (auth.otpProvider == 'openwa') ...[
                    const SizedBox(height: 12),
                    Container(
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                        color: RidsColors.neonGreenSoft,
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(
                          color: RidsColors.neonGreen.withValues(alpha: 0.5),
                        ),
                      ),
                      child: const Row(
                        children: [
                          Icon(
                            Icons.chat_bubble_outline_rounded,
                            color: RidsColors.neonGreen,
                            size: 18,
                          ),
                          SizedBox(width: 8),
                          Expanded(
                            child: Text(
                              'OTP sent via WhatsApp. Please check your WhatsApp messages.',
                              style: TextStyle(
                                color: RidsColors.neonGreen,
                                fontWeight: FontWeight.w600,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                  if (auth.sandboxOtpHint != null) ...[
                    const SizedBox(height: 12),
                    Container(
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                        color: RidsColors.neonGreenSoft,
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(
                          color: RidsColors.neonGreen.withValues(alpha: 0.5),
                        ),
                      ),
                      child: Row(
                        children: [
                          const Icon(
                            Icons.developer_mode,
                            color: RidsColors.neonGreen,
                            size: 18,
                          ),
                          const SizedBox(width: 8),
                          Expanded(
                            child: Text(
                              'Sandbox OTP: ${auth.sandboxOtpHint}',
                              style: const TextStyle(
                                color: RidsColors.neonGreen,
                                fontWeight: FontWeight.w600,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                  const SizedBox(height: 20),
                  RidsPrimaryButton(
                    label: RidsStrings.t(lang, 'verifyOtp'),
                    isLoading: auth.isLoading,
                    onPressed: _verifyOtp,
                  ),
                  const SizedBox(height: 16),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      TextButton(
                        onPressed: () => setState(() {
                          _otpSent = false;
                          _otpController.clear();
                        }),
                        child: const Text(
                          'Change Number',
                          style: TextStyle(color: RidsColors.silver),
                        ),
                      ),
                      TextButton(
                        onPressed: _resendSeconds == 0 && !auth.isLoading
                            ? _sendOtp
                            : null,
                        child: Text(
                          _resendSeconds > 0
                              ? 'Resend OTP in ${_resendSeconds}s'
                              : 'Resend OTP',
                          style: TextStyle(
                            color: _resendSeconds == 0
                                ? RidsColors.neonGreen
                                : RidsColors.silverMuted,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                      ),
                    ],
                  ),
                ],
                if (auth.error != null) ...[
                  const SizedBox(height: 16),
                  Container(
                    padding: const EdgeInsets.all(14),
                    decoration: BoxDecoration(
                      color: RidsColors.danger.withValues(alpha: 0.14),
                      borderRadius: BorderRadius.circular(12),
                      border: Border.all(
                        color: RidsColors.danger.withValues(alpha: 0.5),
                      ),
                    ),
                    child: Row(
                      children: [
                        const Icon(
                          Icons.error_outline,
                          color: RidsColors.danger,
                          size: 18,
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: Text(
                            auth.error!,
                            style: const TextStyle(color: RidsColors.white),
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
                const SizedBox(height: 40),
                const Text(
                  'By continuing, you agree to receive a WhatsApp or SMS verification code from RIDS Mobility India.',
                  style: TextStyle(
                    color: RidsColors.silverMuted,
                    fontSize: 12,
                    height: 1.5,
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
