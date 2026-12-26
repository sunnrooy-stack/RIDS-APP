import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../../core/theme/captain_theme.dart';
import '../../../shared/services/captain_providers.dart';
import '../../../shared/widgets/captain_logo.dart';

class CaptainLoginScreen extends ConsumerStatefulWidget {
  const CaptainLoginScreen({super.key});

  @override
  ConsumerState<CaptainLoginScreen> createState() => _CaptainLoginScreenState();
}

class _CaptainLoginScreenState extends ConsumerState<CaptainLoginScreen> {
  final _phoneCtrl = TextEditingController();
  final _otpCtrl = TextEditingController();
  final _formKey = GlobalKey<FormState>();
  bool _otpSent = false;
  int _resendSeconds = 0;
  Timer? _timer;

  void _startCooldown([int secs = 30]) {
    _timer?.cancel();
    setState(() => _resendSeconds = secs);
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
    final ok = await ref
        .read(captainAuthProvider.notifier)
        .sendOtp('+91${_phoneCtrl.text.trim()}');
    if (ok && mounted) {
      final authState = ref.read(captainAuthProvider);
      final hint = authState.sandboxOtpHint;
      if (hint != null && hint.length == 6) {
        _otpCtrl.text = hint;
      } else {
        _otpCtrl.clear();
      }
      setState(() => _otpSent = true);
      _startCooldown(authState.resendAfterSeconds);
    }
  }

  Future<void> _verifyOtp() async {
    final otp = _otpCtrl.text.trim();
    if (otp.length != 6) return;
    final ok = await ref.read(captainAuthProvider.notifier).verifyOtp(otp);
    if (!ok || !mounted) return;
    final status = ref.read(captainAuthProvider).status;
    if (status == CaptainAuthStatus.needsOnboarding) {
      context.go('/register');
    } else if (status == CaptainAuthStatus.authenticated) {
      context.go('/home');
    }
  }

  void _showForgotAccess() {
    showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: CaptainColors.charcoal,
        title: const Text('Recover Captain Access'),
        content: const Text(
          'RIDS Captain uses mobile OTP authentication. If you changed your registered +91 number or your account is locked, contact RIDS Captain Support at +91 1800-000-743 with your Driving Licence number.',
          style: TextStyle(color: CaptainColors.silver, height: 1.4),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: const Text('OK'),
          ),
        ],
      ),
    );
  }

  @override
  void dispose() {
    _timer?.cancel();
    _phoneCtrl.dispose();
    _otpCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(captainAuthProvider);

    return Scaffold(
      backgroundColor: CaptainColors.pureBlack,
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(24),
          child: Form(
            key: _formKey,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const SizedBox(height: 12),
                const CaptainWordmark(fontSize: 20),
                const SizedBox(height: 36),
                Text(
                  _otpSent ? 'Verify Captain OTP' : 'Captain Sign In',
                  style: const TextStyle(
                    color: CaptainColors.white,
                    fontSize: 28,
                    fontWeight: FontWeight.w900,
                  ),
                ),
                const SizedBox(height: 8),
                Text(
                  _otpSent
                      ? auth.otpProvider == 'openwa'
                          ? 'Enter the 6-digit OTP sent on WhatsApp to +91 ${_phoneCtrl.text.trim()}'
                          : 'Enter the 6-digit OTP sent to +91 ${_phoneCtrl.text.trim()}'
                      : 'Sign in or register as a RIDS Bike, Auto, or Cab Captain',
                  style: const TextStyle(
                    color: CaptainColors.silver,
                    fontSize: 14,
                  ),
                ),
                const SizedBox(height: 28),
                if (!_otpSent) ...[
                  TextFormField(
                    controller: _phoneCtrl,
                    keyboardType: TextInputType.phone,
                    maxLength: 10,
                    inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                    style: const TextStyle(
                      fontSize: 18,
                      fontWeight: FontWeight.w700,
                      letterSpacing: 1.4,
                    ),
                    decoration: const InputDecoration(
                      counterText: '',
                      labelText: 'Indian Mobile Number',
                      hintText: '9900001111',
                      prefixText: '🇮🇳 +91  ',
                      prefixStyle: TextStyle(
                        color: CaptainColors.gold,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                    validator: (v) {
                      if (!RegExp(r'^[6-9]\d{9}$').hasMatch(v?.trim() ?? '')) {
                        return 'Enter a valid 10-digit Indian mobile number';
                      }
                      return null;
                    },
                  ),
                  const SizedBox(height: 22),
                  CaptainPrimaryButton(
                    label: 'Send OTP',
                    color: CaptainColors.neonGreen,
                    isLoading: auth.isLoading,
                    onPressed: _sendOtp,
                  ),
                  const SizedBox(height: 12),
                  Align(
                    alignment: Alignment.centerRight,
                    child: TextButton(
                      onPressed: _showForgotAccess,
                      child: const Text(
                        'Lost access to mobile number?',
                        style: TextStyle(color: CaptainColors.gold, fontSize: 12),
                      ),
                    ),
                  ),
                ] else ...[
                  TextField(
                    controller: _otpCtrl,
                    keyboardType: TextInputType.number,
                    maxLength: 6,
                    autofillHints: const [AutofillHints.oneTimeCode],
                    textAlign: TextAlign.center,
                    inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                    style: const TextStyle(
                      fontSize: 26,
                      fontWeight: FontWeight.w900,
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
                        color: CaptainColors.neonGreenSoft,
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(
                          color: CaptainColors.neonGreen.withValues(alpha: 0.5),
                        ),
                      ),
                      child: const Row(
                        children: [
                          Icon(
                            Icons.chat_bubble_outline_rounded,
                            color: CaptainColors.neonGreen,
                            size: 18,
                          ),
                          SizedBox(width: 8),
                          Expanded(
                            child: Text(
                              'OTP sent via WhatsApp. Please check your WhatsApp messages.',
                              style: TextStyle(
                                color: CaptainColors.neonGreen,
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
                        color: CaptainColors.neonGreenSoft,
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(
                          color: CaptainColors.neonGreen.withValues(alpha: 0.5),
                        ),
                      ),
                      child: Row(
                        children: [
                          const Icon(
                            Icons.developer_mode,
                            color: CaptainColors.neonGreen,
                            size: 18,
                          ),
                          const SizedBox(width: 8),
                          Expanded(
                            child: Text(
                              'Sandbox OTP (Auto-filled): ${auth.sandboxOtpHint}',
                              style: const TextStyle(
                                color: CaptainColors.neonGreen,
                                fontWeight: FontWeight.w600,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                  const SizedBox(height: 20),
                  CaptainPrimaryButton(
                    label: 'Verify & Continue',
                    isLoading: auth.isLoading,
                    onPressed: _verifyOtp,
                  ),
                  const SizedBox(height: 12),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      TextButton(
                        onPressed: () => setState(() {
                          _otpSent = false;
                          _otpCtrl.clear();
                        }),
                        child: const Text('Change Number'),
                      ),
                      TextButton(
                        onPressed: _resendSeconds == 0 ? _sendOtp : null,
                        child: Text(
                          _resendSeconds > 0
                              ? 'Resend in ${_resendSeconds}s'
                              : 'Resend OTP',
                          style: TextStyle(
                            color: _resendSeconds == 0
                                ? CaptainColors.neonGreen
                                : CaptainColors.silverMuted,
                          ),
                        ),
                      ),
                    ],
                  ),
                ],
                if (auth.error != null) ...[
                  const SizedBox(height: 14),
                  Text(
                    auth.error!,
                    style: const TextStyle(color: CaptainColors.danger),
                  ),
                ],
                const SizedBox(height: 40),
                const Text(
                  'By continuing, you agree to receive a WhatsApp or SMS verification code from RIDS Mobility India.',
                  style: TextStyle(
                    color: CaptainColors.silverMuted,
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
