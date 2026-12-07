'use strict';

// How long a momentary (Press) switch shows "on" in HomeKit before resetting.
const MOMENTARY_RESET_MS = 1000;

function createSwitchAccessory(platform, accessory, device) {
  const { Service, Characteristic } = platform.api.hap;
  const ref = device.ref;
  const cv = platform.controlValues.get(ref) || {};
  const onVal = cv.onValue != null ? cv.onValue : 255;
  const offVal = cv.offValue != null ? cv.offValue : 0;
  const momentary = cv.pressValue != null && cv.onValue == null && cv.offValue == null;

  platform.log.info(`[Switch] ref=${ref} onVal=${onVal} offVal=${offVal} momentary=${momentary} cv=${JSON.stringify(cv)}`);

  let service = accessory.getService(Service.Switch);
  if (!service) service = accessory.addService(Service.Switch, accessory.displayName);

  if (momentary) {
    // Button device: turning the HomeKit switch on sends the HS "Press" control,
    // then the switch flips itself back off. Turning it off does nothing.
    let resetTimer = null;
    service.getCharacteristic(Characteristic.On)
      .onGet(async () => resetTimer != null)
      .onSet(async (value) => {
        if (!value) return;
        try {
          await platform.hs.controlDeviceByValue(ref, cv.pressValue);
          platform.log.info(`[Switch] ref=${ref}: pressed (value ${cv.pressValue})`);
        } catch (e) {
          platform.log.error(`[Switch] ref=${ref}: press failed: ${e.message}`);
          throw e;
        } finally {
          clearTimeout(resetTimer);
          resetTimer = setTimeout(() => {
            resetTimer = null;
            service.updateCharacteristic(Characteristic.On, false);
          }, MOMENTARY_RESET_MS);
        }
      });
    service.updateCharacteristic(Characteristic.On, false);
    return;
  }

  service.getCharacteristic(Characteristic.On)
    .onGet(async () => {
      const d = platform.deviceCache.get(ref);
      return d ? (d.value !== offVal) : false;
    })
    .onSet(async (value) => {
      try {
        const d = platform.deviceCache.get(ref);
        if (d) d.value = value ? onVal : offVal;
        await platform.hs.controlDeviceByValue(ref, value ? onVal : offVal);
      } catch (e) {
        platform.log.error(`[Switch] ref=${ref}: failed to set On=${value}: ${e.message}`);
        throw e;
      }
    });

  platform.hs.onValueChange(ref, (value) => {
    service.updateCharacteristic(Characteristic.On, value !== offVal);
  });
}

module.exports = { createSwitchAccessory };
