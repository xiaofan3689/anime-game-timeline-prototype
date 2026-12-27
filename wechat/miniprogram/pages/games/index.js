const { register } = require('../../core/page')
const { startPicker, pickerView, pickerActions } = require('../../core/game-picker')

register({
  init() {
    this.standalone = true
    startPicker(this)
  },
  project() {
    return { ...pickerView(this), standalone: true }
  },
  ...pickerActions
})
