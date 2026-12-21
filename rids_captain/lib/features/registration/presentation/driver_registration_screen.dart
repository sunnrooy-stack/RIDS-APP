import 'dart:io';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:image_picker/image_picker.dart';
import '../../../core/theme/captain_theme.dart';
import '../../../shared/models/captain_models.dart';
import '../../../shared/services/captain_providers.dart';
import '../../../shared/widgets/captain_logo.dart';

class DriverRegistrationScreen extends ConsumerStatefulWidget {
  const DriverRegistrationScreen({super.key});

  @override
  ConsumerState<DriverRegistrationScreen> createState() =>
      _DriverRegistrationScreenState();
}

class _DriverRegistrationScreenState
    extends ConsumerState<DriverRegistrationScreen> {
  final _formKey = GlobalKey<FormState>();
  final _nameCtrl = TextEditingController();
  final _emailCtrl = TextEditingController();
  final _addressCtrl = TextEditingController();
  final _dobCtrl = TextEditingController(text: '1994-01-15');
  final _cityCtrl = TextEditingController(text: 'Bengaluru');
  final _modelCtrl = TextEditingController();
  final _colorCtrl = TextEditingController();
  final _plateCtrl = TextEditingController();
  final _dlCtrl = TextEditingController();
  final _dlExpiryCtrl = TextEditingController(text: '2030-12-31');
  final _panCtrl = TextEditingController();
  final _rcCtrl = TextEditingController();
  final _insuranceCtrl = TextEditingController();
  final _insuranceExpiryCtrl = TextEditingController(text: '2028-12-31');
  final _fitnessCtrl = TextEditingController();

  VehicleCategory _vehicleCategory = VehicleCategory.auto;
  String? _photoPath;

  Future<void> _pickPhoto() async {
    final img = await ImagePicker().pickImage(
      source: ImageSource.gallery,
      maxWidth: 512,
      imageQuality: 80,
    );
    if (img != null && mounted) {
      setState(() => _photoPath = img.path);
    }
  }

  Future<void> _submit() async {
    if (!_formKey.currentState!.validate()) return;

    final docs = <Map<String, dynamic>>[
      {
        'docType': 'DRIVING_LICENCE',
        'docNumber': _dlCtrl.text.trim().toUpperCase(),
        'expiryDate': _dlExpiryCtrl.text.trim(),
      },
      {
        'docType': 'VEHICLE_RC',
        'docNumber': _rcCtrl.text.trim().isNotEmpty
            ? _rcCtrl.text.trim().toUpperCase()
            : _plateCtrl.text.trim().toUpperCase(),
      },
      {
        'docType': 'VEHICLE_INSURANCE',
        'docNumber': _insuranceCtrl.text.trim().toUpperCase(),
        'expiryDate': _insuranceExpiryCtrl.text.trim(),
      },
      if (_panCtrl.text.trim().isNotEmpty)
        {
          'docType': 'PAN_CARD',
          'docNumber': _panCtrl.text.trim().toUpperCase(),
        },
      if (_fitnessCtrl.text.trim().isNotEmpty)
        {
          'docType': 'FITNESS_PERMIT',
          'docNumber': _fitnessCtrl.text.trim().toUpperCase(),
        },
    ];

    final ok =
        await ref.read(captainAuthProvider.notifier).submitRegistration({
      'fullName': _nameCtrl.text.trim(),
      if (_emailCtrl.text.trim().isNotEmpty) 'email': _emailCtrl.text.trim(),
      'address': _addressCtrl.text.trim(),
      'dob': _dobCtrl.text.trim(),
      if (_photoPath != null) 'photoUrl': _photoPath,
      'workingCity': _cityCtrl.text.trim(),
      'vehicleCategory': _vehicleCategory.apiValue,
      'vehicleModel': _modelCtrl.text.trim(),
      'vehicleColor': _colorCtrl.text.trim(),
      'registrationNumber': _plateCtrl.text.trim().toUpperCase(),
      'serviceCategories': [_vehicleCategory.apiValue],
      'documents': docs,
    });

    if (ok && mounted) {
      context.go('/verification');
    }
  }

  @override
  void dispose() {
    _nameCtrl.dispose();
    _emailCtrl.dispose();
    _addressCtrl.dispose();
    _dobCtrl.dispose();
    _cityCtrl.dispose();
    _modelCtrl.dispose();
    _colorCtrl.dispose();
    _plateCtrl.dispose();
    _dlCtrl.dispose();
    _dlExpiryCtrl.dispose();
    _panCtrl.dispose();
    _rcCtrl.dispose();
    _insuranceCtrl.dispose();
    _insuranceExpiryCtrl.dispose();
    _fitnessCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(captainAuthProvider);

    return Scaffold(
      backgroundColor: CaptainColors.pureBlack,
      appBar: AppBar(title: const Text('Captain KYC & Vehicle Setup')),
      body: Form(
        key: _formKey,
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            Center(
              child: GestureDetector(
                onTap: _pickPhoto,
                child: CircleAvatar(
                  radius: 44,
                  backgroundColor: CaptainColors.charcoal,
                  backgroundImage:
                      _photoPath != null ? FileImage(File(_photoPath!)) : null,
                  child: _photoPath == null
                      ? const Icon(
                          Icons.camera_alt_outlined,
                          color: CaptainColors.gold,
                          size: 32,
                        )
                      : null,
                ),
              ),
            ),
            const SizedBox(height: 8),
            const Center(
              child: Text(
                'Upload Captain Profile Photo',
                style: TextStyle(color: CaptainColors.silverMuted, fontSize: 12),
              ),
            ),
            const SizedBox(height: 18),
            _SectionLabel('PERSONAL DETAILS'),
            TextFormField(
              controller: _nameCtrl,
              decoration: const InputDecoration(labelText: 'Full Name *'),
              validator: (v) =>
                  (v == null || v.trim().length < 2) ? 'Required' : null,
            ),
            const SizedBox(height: 10),
            TextFormField(
              controller: _emailCtrl,
              decoration: const InputDecoration(labelText: 'Email Address'),
            ),
            const SizedBox(height: 10),
            TextFormField(
              controller: _addressCtrl,
              decoration: const InputDecoration(labelText: 'Residential Address *'),
              validator: (v) =>
                  (v == null || v.trim().length < 4) ? 'Required' : null,
            ),
            const SizedBox(height: 10),
            Row(
              children: [
                Expanded(
                  child: TextFormField(
                    controller: _dobCtrl,
                    decoration:
                        const InputDecoration(labelText: 'DOB (YYYY-MM-DD)'),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: TextFormField(
                    controller: _cityCtrl,
                    decoration: const InputDecoration(labelText: 'Working City'),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 18),
            _SectionLabel('VEHICLE DETAILS'),
            DropdownButtonFormField<VehicleCategory>(
              value: _vehicleCategory,
              dropdownColor: CaptainColors.charcoal,
              decoration: const InputDecoration(labelText: 'Vehicle Type *'),
              items: VehicleCategory.values
                  .map((c) => DropdownMenuItem(value: c, child: Text(c.label)))
                  .toList(),
              onChanged: (v) =>
                  setState(() => _vehicleCategory = v ?? VehicleCategory.auto),
            ),
            const SizedBox(height: 10),
            TextFormField(
              controller: _modelCtrl,
              decoration: const InputDecoration(
                labelText: 'Vehicle Model *',
                hintText: 'e.g. Bajaj RE / Honda Activa / Swift Dzire',
              ),
              validator: (v) =>
                  (v == null || v.trim().isEmpty) ? 'Required' : null,
            ),
            const SizedBox(height: 10),
            Row(
              children: [
                Expanded(
                  child: TextFormField(
                    controller: _colorCtrl,
                    decoration: const InputDecoration(labelText: 'Colour *'),
                    validator: (v) =>
                        (v == null || v.trim().isEmpty) ? 'Required' : null,
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: TextFormField(
                    controller: _plateCtrl,
                    textCapitalization: TextCapitalization.characters,
                    decoration: const InputDecoration(
                      labelText: 'Reg. Number *',
                      hintText: 'KA01AB1234',
                    ),
                    validator: (v) =>
                        (v == null || v.trim().length < 5) ? 'Required' : null,
                  ),
                ),
              ],
            ),
            const SizedBox(height: 18),
            _SectionLabel('KYC & COMPLIANCE DOCUMENTS'),
            TextFormField(
              controller: _dlCtrl,
              textCapitalization: TextCapitalization.characters,
              decoration:
                  const InputDecoration(labelText: 'Driving Licence Number *'),
              validator: (v) =>
                  (v == null || v.trim().length < 5) ? 'Required' : null,
            ),
            const SizedBox(height: 10),
            TextFormField(
              controller: _dlExpiryCtrl,
              decoration:
                  const InputDecoration(labelText: 'DL Expiry (YYYY-MM-DD) *'),
            ),
            const SizedBox(height: 10),
            TextFormField(
              controller: _panCtrl,
              textCapitalization: TextCapitalization.characters,
              decoration: const InputDecoration(labelText: 'PAN Number (Optional)'),
            ),
            const SizedBox(height: 10),
            TextFormField(
              controller: _rcCtrl,
              textCapitalization: TextCapitalization.characters,
              decoration: const InputDecoration(
                labelText: 'RC Certificate Number',
              ),
            ),
            const SizedBox(height: 10),
            TextFormField(
              controller: _insuranceCtrl,
              textCapitalization: TextCapitalization.characters,
              decoration:
                  const InputDecoration(labelText: 'Insurance Policy Number *'),
              validator: (v) =>
                  (v == null || v.trim().isEmpty) ? 'Required' : null,
            ),
            const SizedBox(height: 10),
            TextFormField(
              controller: _insuranceExpiryCtrl,
              decoration: const InputDecoration(
                labelText: 'Insurance Expiry (YYYY-MM-DD)',
              ),
            ),
            const SizedBox(height: 10),
            TextFormField(
              controller: _fitnessCtrl,
              textCapitalization: TextCapitalization.characters,
              decoration: const InputDecoration(
                labelText: 'Fitness / Permit Number (Cabs/Autos)',
              ),
            ),
            if (auth.error != null) ...[
              const SizedBox(height: 12),
              Text(
                auth.error!,
                style: const TextStyle(color: CaptainColors.danger),
              ),
            ],
            const SizedBox(height: 22),
            CaptainPrimaryButton(
              label: 'Submit KYC & Vehicle Details',
              color: CaptainColors.gold,
              isLoading: auth.isLoading,
              onPressed: _submit,
            ),
            const SizedBox(height: 24),
          ],
        ),
      ),
    );
  }
}

class _SectionLabel extends StatelessWidget {
  final String text;
  const _SectionLabel(this.text);

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Text(
        text,
        style: const TextStyle(
          color: CaptainColors.gold,
          fontSize: 11,
          fontWeight: FontWeight.w800,
          letterSpacing: 1.3,
        ),
      ),
    );
  }
}
