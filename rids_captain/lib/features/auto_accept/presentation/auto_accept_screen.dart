import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/config/api_endpoints.dart';
import '../../../core/network/api_client.dart';
import '../../../core/theme/captain_theme.dart';
import '../../../shared/models/captain_models.dart';
import '../../../shared/services/captain_providers.dart';
import '../../../shared/widgets/captain_logo.dart';

class AutoAcceptScreen extends ConsumerStatefulWidget {
  const AutoAcceptScreen({super.key});

  @override
  ConsumerState<AutoAcceptScreen> createState() => _AutoAcceptScreenState();
}

class _AutoAcceptScreenState extends ConsumerState<AutoAcceptScreen> {
  bool _enabled = false;
  bool _consentAccepted = false;
  final _minKmCtrl = TextEditingController(text: '3');
  final _maxKmCtrl = TextEditingController(text: '40');
  final _minFareCtrl = TextEditingController(text: '80');
  final _maxPickupCtrl = TextEditingController(text: '3');
  final _pickupAreaCtrl = TextEditingController();
  final _dropAreaCtrl = TextEditingController();
  final _zoneCtrl = TextEditingController();
  final Set<VehicleCategory> _selectedCats = {};
  bool _loading = true;
  bool _saving = false;

  @override
  void initState() {
    super.initState();
    _loadPrefs();
  }

  Future<void> _loadPrefs() async {
    try {
      final res = await ref
          .read(captainApiClientProvider)
          .get(CaptainEndpoints.autoAcceptPrefs);
      final prefs = AutoAcceptPreferences.fromJson(res);
      if (mounted) {
        setState(() {
          _enabled = prefs.enabled;
          _consentAccepted = prefs.enabled;
          _minKmCtrl.text = prefs.minTripKm.toStringAsFixed(0);
          _maxKmCtrl.text = prefs.maxTripKm.toStringAsFixed(0);
          _minFareCtrl.text = prefs.minFare.toStringAsFixed(0);
          _maxPickupCtrl.text = prefs.maxPickupKm.toStringAsFixed(0);
          _pickupAreaCtrl.text = prefs.preferredPickupArea ?? '';
          _dropAreaCtrl.text = prefs.preferredDropArea ?? '';
          _zoneCtrl.text = prefs.preferredWorkingZone ?? '';
          if (prefs.vehicleCategories != null) {
            _selectedCats.addAll(prefs.vehicleCategories!);
          }
          _loading = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _save() async {
    if (_enabled && !_consentAccepted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Please confirm explicit consent to activate Auto-Accept'),
        ),
      );
      return;
    }

    setState(() => _saving = true);
    try {
      await ref.read(captainApiClientProvider).post(
        CaptainEndpoints.autoAcceptPrefs,
        data: {
          'enabled': _enabled,
          'consentAccepted': _consentAccepted,
          'minTripKm': double.tryParse(_minKmCtrl.text) ?? 0,
          'maxTripKm': double.tryParse(_maxKmCtrl.text) ?? 100,
          'minFare': double.tryParse(_minFareCtrl.text) ?? 0,
          'maxPickupKm': double.tryParse(_maxPickupCtrl.text) ?? 5,
          if (_pickupAreaCtrl.text.trim().isNotEmpty)
            'preferredPickupArea': _pickupAreaCtrl.text.trim(),
          if (_dropAreaCtrl.text.trim().isNotEmpty)
            'preferredDropArea': _dropAreaCtrl.text.trim(),
          if (_zoneCtrl.text.trim().isNotEmpty)
            'preferredWorkingZone': _zoneCtrl.text.trim(),
          if (_selectedCats.isNotEmpty)
            'vehicleCategories': _selectedCats.map((e) => e.apiValue).toList(),
        },
      );
      if (mounted) {
        setState(() => _saving = false);
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              _enabled
                  ? 'Smart Auto-Accept activated for RIDS rides'
                  : 'Smart Auto-Accept turned OFF',
            ),
          ),
        );
      }
    } on CaptainException catch (e) {
      if (mounted) {
        setState(() => _saving = false);
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(e.message)));
      }
    }
  }

  @override
  void dispose() {
    _minKmCtrl.dispose();
    _maxKmCtrl.dispose();
    _minFareCtrl.dispose();
    _maxPickupCtrl.dispose();
    _pickupAreaCtrl.dispose();
    _dropAreaCtrl.dispose();
    _zoneCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: CaptainColors.pureBlack,
      appBar: AppBar(title: const Text('Smart Auto-Accept (RIDS)')),
      body: _loading
          ? const Center(
              child: CircularProgressIndicator(color: CaptainColors.neonGreen),
            )
          : ListView(
              padding: const EdgeInsets.all(16),
              children: [
                Container(
                  padding: const EdgeInsets.all(16),
                  decoration: CaptainTheme.cardDecoration(
                    highlighted: _enabled,
                    radius: 18,
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      SwitchListTile(
                        contentPadding: EdgeInsets.zero,
                        title: const Text(
                          'Enable RIDS Smart Auto-Accept',
                          style: TextStyle(fontWeight: FontWeight.w800),
                        ),
                        subtitle: const Text(
                          'OFF by default. Only assigns eligible RIDS rides matching your filters below.',
                          style: TextStyle(
                            color: CaptainColors.silverMuted,
                            fontSize: 12,
                          ),
                        ),
                        value: _enabled,
                        activeColor: CaptainColors.pureBlack,
                        activeTrackColor: CaptainColors.neonGreen,
                        onChanged: (v) => setState(() => _enabled = v),
                      ),
                      if (_enabled)
                        CheckboxListTile(
                          contentPadding: EdgeInsets.zero,
                          value: _consentAccepted,
                          activeColor: CaptainColors.neonGreen,
                          checkColor: CaptainColors.pureBlack,
                          onChanged: (v) =>
                              setState(() => _consentAccepted = v ?? false),
                          title: const Text(
                            'I explicitly consent to automatic assignment of eligible RIDS rides while I am ONLINE & available. I can disable this anytime.',
                            style: TextStyle(
                              fontSize: 12,
                              color: CaptainColors.silver,
                            ),
                          ),
                        ),
                    ],
                  ),
                ),
                const SizedBox(height: 16),
                Row(
                  children: [
                    Expanded(
                      child: TextField(
                        controller: _minFareCtrl,
                        keyboardType: TextInputType.number,
                        decoration:
                            const InputDecoration(labelText: 'Min Fare (₹)'),
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: TextField(
                        controller: _maxPickupCtrl,
                        keyboardType: TextInputType.number,
                        decoration: const InputDecoration(
                          labelText: 'Max Pickup (KM)',
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                Row(
                  children: [
                    Expanded(
                      child: TextField(
                        controller: _minKmCtrl,
                        keyboardType: TextInputType.number,
                        decoration:
                            const InputDecoration(labelText: 'Min Trip (KM)'),
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: TextField(
                        controller: _maxKmCtrl,
                        keyboardType: TextInputType.number,
                        decoration:
                            const InputDecoration(labelText: 'Max Trip (KM)'),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: _pickupAreaCtrl,
                  decoration: const InputDecoration(
                    labelText: 'Preferred Pickup Area (Optional)',
                    hintText: 'e.g. Indiranagar',
                  ),
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: _dropAreaCtrl,
                  decoration: const InputDecoration(
                    labelText: 'Preferred Drop Area (Optional)',
                    hintText: 'e.g. Whitefield',
                  ),
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: _zoneCtrl,
                  decoration: const InputDecoration(
                    labelText: 'Preferred Working Zone (Optional)',
                    hintText: 'e.g. Central Bengaluru',
                  ),
                ),
                const SizedBox(height: 14),
                const Text(
                  'ELIGIBLE VEHICLE TYPES',
                  style: TextStyle(
                    color: CaptainColors.gold,
                    fontSize: 11,
                    fontWeight: FontWeight.w800,
                  ),
                ),
                const SizedBox(height: 8),
                Wrap(
                  spacing: 8,
                  children: VehicleCategory.values.map((cat) {
                    final sel = _selectedCats.contains(cat);
                    return FilterChip(
                      label: Text(cat.label),
                      selected: sel,
                      selectedColor: CaptainColors.neonGreenSoft,
                      onSelected: (v) {
                        setState(() {
                          if (v) {
                            _selectedCats.add(cat);
                          } else {
                            _selectedCats.remove(cat);
                          }
                        });
                      },
                    );
                  }).toList(),
                ),
                const SizedBox(height: 22),
                CaptainPrimaryButton(
                  label: 'Save Auto-Accept Preferences',
                  color: CaptainColors.gold,
                  isLoading: _saving,
                  onPressed: _save,
                ),
              ],
            ),
    );
  }
}
